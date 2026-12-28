import json
from unittest.mock import Mock, patch

import os
import subprocess
import sys
import requests
from django.contrib.auth import get_user_model
from django.contrib.gis.geos import Point
from django.core.exceptions import ImproperlyConfigured
from django.test import SimpleTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.businesses.clients import geocode as geocode_client
from apps.businesses.events import (
    dispatch_pending_outbox_events,
    enqueue_listing_event,
    publish_listing_event,
)
from apps.businesses.management.commands.seed_businesses import seed_businesses_from_csv
from apps.businesses.models import Business, Category, OutboxEvent, Region, SubCity

PUBLISH = "apps.businesses.events.publish_listing_event"
GEOCODE = "apps.businesses.views.geocode"


class PublisherTests(SimpleTestCase):
    def test_message_follows_the_notification_contract(self):
        with patch("apps.businesses.events.pika") as pika:
            published = publish_listing_event(
                "listing_rejected",
                "owner@example.test",
                7,
                "Abeba Cafe",
                "Address is incomplete",
            )
        self.assertTrue(published)
        channel = pika.BlockingConnection.return_value.channel.return_value
        channel.exchange_declare.assert_called_once_with(
            exchange="business.events", exchange_type="topic", durable=True
        )
        channel.queue_declare.assert_not_called()
        sent = channel.basic_publish.call_args.kwargs
        self.assertEqual(sent["exchange"], "business.events")
        self.assertEqual(sent["routing_key"], "listing_rejected")
        self.assertEqual(
            json.loads(sent["body"]),
            {
                "event": "listing_rejected",
                "recipient": "owner@example.test",
                "data": {
                    "business_id": 7,
                    "business_name": "Abeba Cafe",
                    "reason": "Address is incomplete",
                },
            },
        )
        pika.BasicProperties.assert_called_once_with(
            content_type="application/json", delivery_mode=2
        )

    def test_submitted_and_approved_events_omit_reason_when_empty(self):
        for event in ("listing_submitted", "listing_approved"):
            with self.subTest(event=event):
                with patch("apps.businesses.events.pika") as pika:
                    published = publish_listing_event(
                        event, "owner@example.test", 12, "Abeba Cafe"
                    )
                self.assertTrue(published)
                channel = pika.BlockingConnection.return_value.channel.return_value
                sent = channel.basic_publish.call_args.kwargs
                self.assertEqual(sent["routing_key"], event)
                self.assertEqual(
                    json.loads(sent["body"]),
                    {
                        "event": event,
                        "recipient": "owner@example.test",
                        "data": {"business_id": 12, "business_name": "Abeba Cafe"},
                    },
                )

    def test_invalid_recipient_email_blocks_publishing(self):
        with patch("apps.businesses.events.pika") as pika:
            published = publish_listing_event(
                "listing_submitted", "not-an-email", 7, "Abeba Cafe"
            )
        self.assertFalse(published)
        pika.BlockingConnection.assert_not_called()

    def test_a_broker_failure_never_breaks_the_request(self):
        with patch("apps.businesses.events.pika") as pika:
            pika.BlockingConnection.side_effect = OSError("broker down")
            published = publish_listing_event(
                "listing_approved", "owner@example.test", 7, "Abeba Cafe"
            )
        self.assertFalse(published)


class GeocodingClientTests(SimpleTestCase):
    def test_valid_address_returns_lat_lng(self):
        response = Mock(status_code=200)
        response.json.return_value = {"latitude": 8.9974, "longitude": 38.7869}
        with patch("apps.businesses.clients.requests.post", return_value=response):
            self.assertEqual(
                geocode_client("Bole Road, Bole, Addis Ababa, Ethiopia"),
                (8.9974, 38.7869),
            )

    def test_missing_or_invalid_address_returns_none(self):
        self.assertIsNone(geocode_client("   "))
        for status_code in (400, 404, 502):
            response = Mock(status_code=status_code)
            with patch("apps.businesses.clients.requests.post", return_value=response):
                self.assertIsNone(geocode_client("Invalid Place"))

    def test_network_error_returns_none(self):
        with patch(
            "apps.businesses.clients.requests.post",
            side_effect=requests.RequestException("down"),
        ):
            self.assertIsNone(geocode_client("Bole Road, Addis Ababa"))


class ListingEventAndRegistrationTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.owner = User.objects.create_user(
            "owner", email="owner@example.test", password="x"
        )
        cls.admin = User.objects.create_user("admin", password="x", is_staff=True)
        region = Region.objects.create(name="Addis Ababa")
        cls.sub_city = SubCity.objects.create(name="Bole", region=region)
        cls.arada = SubCity.objects.create(name="Arada", region=region)
        cls.category = Category.objects.create(name="Cafe")
        cls.payload = {
            "name": "Abeba Cafe",
            "category": cls.category.id,
            "sub_city": cls.sub_city.id,
            "address": "Bole Road",
            "phone": "+251911000000",
            "email": "contact@abebacafe.example.et",
            "location": "SRID=4326;POINT(38.76 8.99)",
        }

    def call(self, user, method, url, data=None):
        self.client.force_authenticate(user)
        with self.captureOnCommitCallbacks(execute=True):
            return getattr(self.client, method)(url, data or {}, format="json")

    def register(self, payload=None):
        response = self.call(
            self.owner, "post", reverse("business-list-create"), payload or self.payload
        )
        self.assertEqual(response.status_code, 201, response.content)
        return response.json()["id"]

    def test_registration_publishes_listing_submitted(self):
        with patch(PUBLISH) as publish:
            business_id = self.register()
        publish.assert_called_once_with(
            "listing_submitted", "owner@example.test", business_id, "Abeba Cafe", ""
        )

    def test_approval_publishes_once(self):
        with patch(PUBLISH) as publish:
            business_id = self.register()
            publish.reset_mock()
            url = reverse("business-approve", args=[business_id])
            self.call(self.admin, "patch", url)
            self.call(self.admin, "patch", url)  # second click: no second e-mail
        publish.assert_called_once_with(
            "listing_approved", "owner@example.test", business_id, "Abeba Cafe", ""
        )

    def test_rejection_requires_reason_and_publishes_reason(self):
        with patch(PUBLISH) as publish:
            business_id = self.register()
            publish.reset_mock()

            missing_reason = self.call(
                self.admin, "patch", reverse("business-reject", args=[business_id]), {}
            )
            self.assertEqual(missing_reason.status_code, 400)
            publish.assert_not_called()

            response = self.call(
                self.admin,
                "patch",
                reverse("business-reject", args=[business_id]),
                {"reason": "Address is incomplete"},
            )
        self.assertEqual(response.status_code, 200, response.content)
        business = Business.objects.get(id=business_id)
        self.assertEqual(business.status, "rejected")
        self.assertEqual(business.rejection_reason, "Address is incomplete")
        publish.assert_called_once_with(
            "listing_rejected",
            "owner@example.test",
            business_id,
            "Abeba Cafe",
            "Address is incomplete",
        )

    def test_owner_cannot_reject_a_listing(self):
        with patch(PUBLISH):
            business_id = self.register()
        response = self.call(
            self.owner,
            "patch",
            reverse("business-reject", args=[business_id]),
            {"reason": "No"},
        )
        self.assertEqual(response.status_code, 403)

    def test_owner_without_valid_email_gets_no_event(self):
        for bad_email in ("", "invalid-email"):
            with self.subTest(bad_email=bad_email):
                self.owner.email = bad_email
                self.owner.save()
                with patch(PUBLISH) as publish:
                    self.register()
                publish.assert_not_called()

    def test_missing_and_invalid_address_and_phone_rejected_on_create(self):
        bad_payloads = [
            {k: v for k, v in self.payload.items() if k != "address"},
            {**self.payload, "address": "   "},
            {**self.payload, "address": "123"},
            {**self.payload, "phone": "abc"},
        ]
        for bad in bad_payloads:
            with self.subTest(bad=bad):
                response = self.call(
                    self.owner, "post", reverse("business-list-create"), bad
                )
                self.assertEqual(response.status_code, 400)

    def test_missing_location_is_geocoded_from_the_address(self):
        payload = {k: v for k, v in self.payload.items() if k != "location"}
        with patch(PUBLISH), patch(GEOCODE, return_value=(8.99, 38.76)) as geocode:
            business_id = self.register(payload)
        geocode.assert_called_once_with("Bole Road, Bole, Addis Ababa, Ethiopia")
        location = Business.objects.get(id=business_id).location
        self.assertAlmostEqual(location.x, 38.76)
        self.assertAlmostEqual(location.y, 8.99)

    def test_registration_still_works_when_geocoding_fails(self):
        payload = {k: v for k, v in self.payload.items() if k != "location"}
        with patch(PUBLISH), patch(GEOCODE, return_value=None):
            business_id = self.register(payload)
        self.assertIsNone(Business.objects.get(id=business_id).location)

    def test_a_supplied_location_is_not_geocoded(self):
        with patch(PUBLISH), patch(GEOCODE) as geocode:
            self.register()
        geocode.assert_not_called()

    def test_edit_flow_regeocodes_and_resubmits_rejected_business(self):
        with patch(PUBLISH), patch(GEOCODE):
            business_id = self.register()

        # Reject it first
        with patch(PUBLISH):
            self.call(
                self.admin,
                "patch",
                reverse("business-reject", args=[business_id]),
                {"reason": "Update street"},
            )

        # Owner edits address -> re-geocodes, clears rejection_reason, resets to pending, emits listing_submitted
        with patch(PUBLISH) as publish, patch(
            GEOCODE, return_value=(9.0331, 38.7501)
        ) as geocode:
            edited = self.call(
                self.owner,
                "patch",
                reverse("business-detail", args=[business_id]),
                {"address": "Churchill Avenue", "sub_city": self.arada.id},
            )
        self.assertEqual(edited.status_code, 200, edited.content)
        geocode.assert_called_once_with("Churchill Avenue, Arada, Addis Ababa, Ethiopia")
        data = edited.json()
        self.assertEqual(data["status"], "pending")
        self.assertEqual(data["rejection_reason"], "")
        self.assertAlmostEqual(data["latitude"], 9.0331)
        self.assertAlmostEqual(data["longitude"], 38.7501)
        publish.assert_called_once_with(
            "listing_submitted", "owner@example.test", business_id, "Abeba Cafe", ""
        )

    def test_owner_cannot_edit_approved_business(self):
        with patch(PUBLISH):
            business_id = self.register()
            self.call(self.admin, "patch", reverse("business-approve", args=[business_id]))

        response = self.call(
            self.owner,
            "patch",
            reverse("business-detail", args=[business_id]),
            {"name": "Renamed"},
        )
        self.assertEqual(response.status_code, 403)

    def test_public_category_and_sub_city_lookups(self):
        self.client.force_authenticate(None)
        categories = self.client.get(reverse("business-categories"))
        sub_cities = self.client.get(reverse("business-sub-cities"))
        self.assertEqual(categories.status_code, 200)
        self.assertEqual(sub_cities.status_code, 200)
        self.assertEqual(categories.json()[0]["name"], "Cafe")
        self.assertEqual(sub_cities.json()[0]["region_name"], "Addis Ababa")

    def test_public_directory_is_nationwide_and_paginated(self):
        amhara = Region.objects.create(name="Amhara")
        bahir_dar = SubCity.objects.create(name="Bahir Dar Center", region=amhara)
        far_approved = Business.objects.create(
            name="Lake Tana Roasters",
            category=self.category,
            sub_city=bahir_dar,
            owner=self.owner,
            address="Giorgis St, Bahir Dar",
            location=Point(37.3908, 11.5936, srid=4326),
            status="approved",
        )
        Business.objects.create(
            name="Hidden Pending Shop",
            category=self.category,
            sub_city=self.sub_city,
            owner=self.owner,
            address="Bole Rd",
            status="pending",
        )

        self.client.force_authenticate(None)
        res = self.client.get(
            reverse("business-public-list"),
            {"page": 1, "page_size": 1, "region": "Amhara"},
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body["count"], 1)
        self.assertEqual(body["results"][0]["id"], far_approved.id)
        self.assertNotIn("owner_email", body["results"][0])

        detail = self.client.get(
            reverse("business-public-detail", args=[far_approved.id])
        )
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()["name"], "Lake Tana Roasters")


class OutboxAndSeedTests(APITestCase):
    def test_outbox_deduplicates_and_retries_when_broker_recovers(self):
        first, created1 = enqueue_listing_event(
            "listing_submitted",
            "owner@example.test",
            55,
            "Ethio Cafe",
            dedup_key="listing_submitted:55:t1",
        )
        second, created2 = enqueue_listing_event(
            "listing_submitted",
            "owner@example.test",
            55,
            "Ethio Cafe",
            dedup_key="listing_submitted:55:t1",
        )
        self.assertTrue(created1)
        self.assertFalse(created2)
        self.assertEqual(first.id, second.id)

        with patch("apps.businesses.events.pika") as pika:
            pika.BlockingConnection.side_effect = OSError("broker down")
            res1 = dispatch_pending_outbox_events()
        self.assertEqual((res1["sent"], res1["deferred"]), (0, 1))
        first.refresh_from_db()
        self.assertEqual(first.status, "pending")
        self.assertEqual(first.attempts, 1)

        first.next_retry_at = timezone.now()
        first.save(update_fields=["next_retry_at"])
        with patch("apps.businesses.events.pika"):
            res2 = dispatch_pending_outbox_events()
        self.assertEqual((res2["sent"], res2["deferred"]), (1, 0))
        first.refresh_from_db()
        self.assertEqual(first.status, "sent")
        self.assertIsNotNone(first.sent_at)

    def test_seed_businesses_from_csv_is_idempotent(self):
        first = seed_businesses_from_csv()
        second = seed_businesses_from_csv()
        self.assertEqual(first["created"], first["total"])
        self.assertEqual(second["created"], 0)
        self.assertEqual(second["updated"], second["total"])
        self.assertEqual(Business.objects.count(), first["total"])


class ProductionSettingsTests(SimpleTestCase):
    def test_prod_settings_reject_missing_secret_or_hosts(self):
        env = {
            **os.environ,
            "DJANGO_SETTINGS_MODULE": "config.settings.prod",
            "DJANGO_SECRET_KEY": "local-development-only-change-me",
            "DJANGO_ALLOWED_HOSTS": "example.com",
        }
        proc = subprocess.run(
            [sys.executable, "-c", "import django; django.setup()"],
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn("DJANGO_SECRET_KEY", proc.stderr)

from datetime import timedelta
import json
import logging
import os

import pika
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import transaction
from django.utils import timezone

from .models import OutboxEvent
from apps.accounts.events import wake_notification_service

log = logging.getLogger("core_api.events")

EXCHANGE = "business.events"
ALLOWED_EVENTS = ("listing_submitted", "listing_approved", "listing_rejected")


def is_valid_recipient_email(recipient: str) -> bool:
    cleaned = (recipient or "").strip()
    if not cleaned:
        return False
    try:
        validate_email(cleaned)
    except ValidationError:
        return False
    return True


def build_event_body(event, recipient, business_id, business_name, reason=""):
    data = {"business_id": business_id, "business_name": business_name}
    if reason:
        data["reason"] = reason
    return {"event": event, "recipient": recipient, "data": data}


def publish_listing_event(event, recipient, business_id, business_name, reason=""):
    wake_notification_service()
    if event not in ALLOWED_EVENTS:
        raise ValueError(f"Unsupported listing event: {event}")

    cleaned_recipient = (recipient or "").strip()
    if not is_valid_recipient_email(cleaned_recipient):
        log.warning("invalid owner e-mail for business %s; %s not sent", business_id, event)
        return False

    body = build_event_body(event, cleaned_recipient, business_id, business_name, reason)
    try:
        params = pika.URLParameters(
            os.getenv("RABBITMQ_URL", "amqp://guest:guest@rabbitmq:5672/")
        )
        params.socket_timeout = 5
        params.blocked_connection_timeout = 5
        connection = pika.BlockingConnection(params)
        try:
            channel = connection.channel()
            channel.exchange_declare(
                exchange=EXCHANGE, exchange_type="topic", durable=True
            )
            channel.basic_publish(
                exchange=EXCHANGE,
                routing_key=event,
                body=json.dumps(body),
                properties=pika.BasicProperties(
                    content_type="application/json",
                    delivery_mode=2,
                ),
            )
        finally:
            connection.close()
        log.info("published %s for business %s", event, business_id)
        return True
    except Exception:
        log.exception("could not publish %s for business %s", event, business_id)
        return False


def enqueue_listing_event(
    event,
    recipient,
    business_id,
    business_name,
    reason="",
    dedup_key=None,
):
    if event not in ALLOWED_EVENTS:
        raise ValueError(f"Unsupported listing event: {event}")

    cleaned_recipient = (recipient or "").strip()
    if not is_valid_recipient_email(cleaned_recipient):
        log.warning("invalid owner e-mail for business %s; %s not queued", business_id, event)
        return None, False

    payload = build_event_body(event, cleaned_recipient, business_id, business_name, reason)
    if dedup_key:
        return OutboxEvent.objects.get_or_create(
            dedup_key=dedup_key,
            defaults={
                "exchange": EXCHANGE,
                "routing_key": event,
                "payload": payload,
            },
        )
    obj = OutboxEvent.objects.create(
        exchange=EXCHANGE,
        routing_key=event,
        payload=payload,
    )
    return obj, True


def dispatch_outbox_event(outbox_event: OutboxEvent) -> bool:
    payload = outbox_event.payload or {}
    data = payload.get("data") or {}
    ok = publish_listing_event(
        outbox_event.routing_key,
        payload.get("recipient", ""),
        data.get("business_id"),
        data.get("business_name", ""),
        data.get("reason", ""),
    )
    now = timezone.now()
    outbox_event.attempts += 1
    if ok:
        outbox_event.status = "sent"
        outbox_event.sent_at = now
        outbox_event.last_error = ""
        outbox_event.save(update_fields=["attempts", "status", "sent_at", "last_error"])
        return True

    delay_seconds = min(300, 15 * (2 ** (outbox_event.attempts - 1)))
    outbox_event.next_retry_at = now + timedelta(seconds=delay_seconds)
    outbox_event.last_error = "Broker publish failed"
    outbox_event.status = (
        "failed" if outbox_event.attempts >= outbox_event.max_attempts else "pending"
    )
    outbox_event.save(
        update_fields=["attempts", "next_retry_at", "last_error", "status"]
    )
    return False


def dispatch_pending_outbox_events(limit: int = 50) -> dict[str, int]:
    now = timezone.now()
    sent = 0
    deferred = 0
    with transaction.atomic():
        pending = list(
            OutboxEvent.objects.select_for_update(skip_locked=True)
            .filter(status="pending", next_retry_at__lte=now)
            .order_by("created_at", "id")[:limit]
        )
        for item in pending:
            if dispatch_outbox_event(item):
                sent += 1
            else:
                deferred += 1
    return {"processed": len(pending), "sent": sent, "deferred": deferred}


def _dispatch_outbox_by_id(outbox_id: int) -> None:
    try:
        outbox_event = OutboxEvent.objects.get(pk=outbox_id, status="pending")
    except OutboxEvent.DoesNotExist:
        return
    dispatch_outbox_event(outbox_event)


def notify_listing(event, business, reason=""):
    recipient = getattr(business.owner, "email", "") or ""
    if not is_valid_recipient_email(recipient):
        log.warning(
            "owner of business %s has no valid e-mail; %s not sent",
            business.id,
            event,
        )
        return
    business_id, business_name = business.id, business.name
    cleaned_recipient = recipient.strip()
    updated_stamp = (
        business.updated_at.isoformat() if getattr(business, "updated_at", None) else ""
    )
    dedup_key = f"{event}:{business_id}:{updated_stamp}" if updated_stamp else None
    outbox_event, created = enqueue_listing_event(
        event,
        cleaned_recipient,
        business_id,
        business_name,
        reason,
        dedup_key=dedup_key,
    )
    if outbox_event is None or not created:
        return
    transaction.on_commit(lambda: _dispatch_outbox_by_id(outbox_event.id))

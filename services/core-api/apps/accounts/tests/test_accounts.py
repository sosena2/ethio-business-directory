from unittest import mock
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

User = get_user_model()


class AuthenticationTests(APITestCase):
    def test_registration_creates_pending_member_and_does_not_accept_admin_role(self):
        response = self.client.post(
            "/api/auth/register/",
            {
                "username": "new-member",
                "email": "member@example.test",
                "password": "StrongPass123!",
                "role": "admin",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        user = User.objects.get(username="new-member")
        self.assertEqual(user.role, User.Role.MEMBER)
        self.assertEqual(user.status, User.Status.PENDING)
        self.assertFalse(user.is_active)
        self.assertNotIn("password", response.data)

    def test_member_can_login_and_read_own_profile(self):
        user = User.objects.create_user(
            username="member", password="StrongPass123!"
        )
        login = self.client.post(
            "/api/auth/token/",
            {"username": "member", "password": "StrongPass123!"},
            format="json",
        )

        self.assertEqual(login.status_code, 200)
        self.assertIn("access", login.data)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
        profile = self.client.get("/api/auth/me/")
        self.assertEqual(profile.status_code, 200)
        self.assertEqual(profile.data["id"], user.id)
        self.assertEqual(profile.data["role"], "member")
        self.assertEqual(profile.data["status"], "approved")

    def test_profile_requires_authentication(self):
        response = self.client.get("/api/auth/me/")
        self.assertEqual(response.status_code, 401)

    def test_registration_requires_an_email(self):
        response = self.client.post(
            "/api/auth/register/",
            {"username": "no-email", "password": "StrongPass123!"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("email", response.data)

    @mock.patch("apps.accounts.events.publish_otp_event")
    def test_registration_publishes_otp_event(self, publish):
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(
                reverse("auth-register"),
                {
                    "username": "otp-user",
                    "email": "otp@example.test",
                    "password": "StrongPass123!",
                },
                format="json",
            )

        self.assertEqual(response.status_code, 201)
        publish.assert_called_once()
        recipient, username, code, minutes = publish.call_args.args
        self.assertEqual(recipient, "otp@example.test")
        self.assertEqual(len(code), 6)
        self.assertEqual(minutes, 5)


class AdminUserApprovalTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_user(
            username="role-admin",
            email="admin@example.test",
            password="StrongPass123!",
            role=User.Role.ADMIN,
        )
        cls.member = User.objects.create_user(
            username="regular-member",
            email="regular@example.test",
            password="StrongPass123!",
            role=User.Role.MEMBER,
        )
        cls.pending_user = User.objects.create_user(
            username="pending-user",
            email="pending@example.test",
            password="StrongPass123!",
            role=User.Role.MEMBER,
            status=User.Status.PENDING,
            is_active=False,
        )
        cls.second_pending = User.objects.create_user(
            username="pending-two",
            email="pending2@example.test",
            password="StrongPass123!",
            role=User.Role.MEMBER,
            status=User.Status.PENDING,
            is_active=False,
        )

    def test_regular_user_cannot_list_or_moderate_users(self):
        self.client.force_authenticate(self.member)
        self.assertEqual(self.client.get(reverse("auth-user-list")).status_code, 403)
        self.assertEqual(
            self.client.patch(
                reverse("auth-user-approve", args=[self.pending_user.id])
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                reverse("auth-user-reject", args=[self.pending_user.id])
            ).status_code,
            403,
        )

    def test_admin_can_list_approve_and_reject_pending_users(self):
        self.client.force_authenticate(self.admin)

        listing = self.client.get(reverse("auth-user-list"), {"status": "pending"})
        self.assertEqual(listing.status_code, 200)
        usernames = {row["username"] for row in listing.json()}
        self.assertEqual(usernames, {"pending-user", "pending-two"})

        approved = self.client.patch(
            reverse("auth-user-approve", args=[self.pending_user.id])
        )
        self.assertEqual(approved.status_code, 200)
        self.pending_user.refresh_from_db()
        self.assertEqual(self.pending_user.status, User.Status.APPROVED)
        self.assertTrue(self.pending_user.is_active)
        self.assertTrue(self.pending_user.is_email_verified)

        # Approved user can log in immediately
        self.client.force_authenticate(None)
        token_res = self.client.post(
            reverse("auth-token"),
            {"username": "pending-user", "password": "StrongPass123!"},
            format="json",
        )
        self.assertEqual(token_res.status_code, 200)

        # Admin rejects second pending user
        self.client.force_authenticate(self.admin)
        rejected = self.client.patch(
            reverse("auth-user-reject", args=[self.second_pending.id])
        )
        self.assertEqual(rejected.status_code, 200)
        self.second_pending.refresh_from_db()
        self.assertEqual(self.second_pending.status, User.Status.REJECTED)
        self.assertFalse(self.second_pending.is_active)

    def test_admin_cannot_reject_own_account(self):
        self.client.force_authenticate(self.admin)
        res = self.client.patch(reverse("auth-user-reject", args=[self.admin.id]))
        self.assertEqual(res.status_code, 400)

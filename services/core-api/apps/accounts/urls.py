from django.urls import path

from .views import (
    AdminUserApproveView,
    AdminUserListView,
    AdminUserRejectView,
    CurrentUserView,
    LoginView,
    RefreshView,
    RegisterView,
    ResendEmailOTPView,
    VerifyEmailOTPView,
)

urlpatterns = [
    path("register/", RegisterView.as_view(), name="auth-register"),
    path("verify-otp/", VerifyEmailOTPView.as_view(), name="auth-verify-otp"),
    path("resend-otp/", ResendEmailOTPView.as_view(), name="auth-resend-otp"),
    path("token/", LoginView.as_view(), name="auth-token"),
    path("token/refresh/", RefreshView.as_view(), name="auth-token-refresh"),
    path("me/", CurrentUserView.as_view(), name="auth-me"),
    path("users/", AdminUserListView.as_view(), name="auth-user-list"),
    path("users/<int:pk>/approve/", AdminUserApproveView.as_view(), name="auth-user-approve"),
    path("users/<int:pk>/reject/", AdminUserRejectView.as_view(), name="auth-user-reject"),
]

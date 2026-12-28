from rest_framework.permissions import BasePermission


def is_admin_user(user) -> bool:
    return bool(
        user
        and user.is_authenticated
        and (getattr(user, "role", None) == "admin" or getattr(user, "is_staff", False))
    )


class IsAdminRole(BasePermission):
    """Allows administrators identified by role == 'admin' or Django is_staff."""

    def has_permission(self, request, view):
        return is_admin_user(request.user)

from rest_framework.permissions import SAFE_METHODS, BasePermission


class IsSuperAdmin(BasePermission):
    def has_permission(self, request, view):
        return bool(request.user.is_authenticated and request.user.is_super_admin)


class IsSuperAdminOrReadOnly(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        return bool(
            user.is_authenticated and (user.is_super_admin or request.method in SAFE_METHODS)
        )


def requires(*codes: str) -> type[BasePermission]:
    """Sanalgan ruxsatlardan kamida bittasi: [requires(Perm.SALE_CREATE)]"""

    class HasGrant(BasePermission):
        def has_permission(self, request, view):
            user = request.user
            return bool(user.is_authenticated and any(user.has_grant(code) for code in codes))

    return HasGrant

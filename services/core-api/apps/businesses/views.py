from django.contrib.gis.geos import Point
from django.db.models import Q
from rest_framework import generics, permissions
from rest_framework.exceptions import PermissionDenied
from rest_framework.pagination import PageNumberPagination

from apps.accounts.permissions import IsAdminRole, is_admin_user
from .clients import geocode
from .events import notify_listing
from .models import Business, Category, SubCity
from .serializers import (
    BusinessRejectionSerializer,
    BusinessSerializer,
    CategorySerializer,
    PublicBusinessSerializer,
    SubCitySerializer,
)
from .services import build_geocoding_query


class PublicBusinessPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


class PublicBusinessListView(generics.ListAPIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    serializer_class = PublicBusinessSerializer
    pagination_class = PublicBusinessPagination

    def get_queryset(self):
        qs = (
            Business.objects.filter(status="approved")
            .select_related("category", "sub_city", "sub_city__region")
            .order_by("name", "id")
        )
        params = self.request.query_params
        query = (params.get("q") or "").strip()
        if query:
            qs = qs.filter(
                Q(name__icontains=query)
                | Q(description__icontains=query)
                | Q(address__icontains=query)
                | Q(category__name__icontains=query)
                | Q(sub_city__name__icontains=query)
                | Q(sub_city__region__name__icontains=query)
            )

        category = (params.get("category") or "").strip()
        if category:
            if category.isdigit():
                qs = qs.filter(category_id=int(category))
            else:
                qs = qs.filter(category__name__iexact=category)

        sub_city = (params.get("sub_city") or params.get("city") or "").strip()
        if sub_city:
            if sub_city.isdigit():
                qs = qs.filter(sub_city_id=int(sub_city))
            else:
                qs = qs.filter(
                    Q(sub_city__name__iexact=sub_city)
                    | Q(sub_city__region__name__iexact=sub_city)
                )

        region = (params.get("region") or "").strip()
        if region:
            qs = qs.filter(sub_city__region__name__iexact=region)

        return qs


class PublicBusinessDetailView(generics.RetrieveAPIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    serializer_class = PublicBusinessSerializer
    queryset = Business.objects.filter(status="approved").select_related(
        "category", "sub_city", "sub_city__region"
    )


class CategoryListView(generics.ListAPIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    serializer_class = CategorySerializer
    queryset = Category.objects.order_by("name")


class SubCityListView(generics.ListAPIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    serializer_class = SubCitySerializer
    queryset = SubCity.objects.select_related("region").order_by("region__name", "name")


class BusinessListCreateView(generics.ListCreateAPIView):
    serializer_class = BusinessSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        if is_admin_user(user):
            return Business.objects.select_related("category", "sub_city", "owner").all()
        return Business.objects.select_related("category", "sub_city", "owner").filter(
            owner=user
        )

    def perform_create(self, serializer):
        data = serializer.validated_data
        location = data.get("location")
        has_explicit_coords = (
            location is not None
            or (data.get("latitude") is not None and data.get("longitude") is not None)
        )
        save_kwargs = {"owner": self.request.user}
        if not has_explicit_coords and data.get("address"):
            coordinates = geocode(build_geocoding_query(data["address"], data["sub_city"]))
            if coordinates:
                latitude, longitude = coordinates
                save_kwargs["location"] = Point(longitude, latitude, srid=4326)
        business = serializer.save(**save_kwargs)
        notify_listing("listing_submitted", business)


class BusinessDetailView(generics.RetrieveUpdateAPIView):
    serializer_class = BusinessSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        if is_admin_user(user):
            return Business.objects.select_related("category", "sub_city", "owner").all()
        return Business.objects.select_related("category", "sub_city", "owner").filter(
            owner=user
        )

    def perform_update(self, serializer):
        business = self.get_object()
        if business.status == "approved" and not is_admin_user(self.request.user):
            raise PermissionDenied(
                "Approved businesses can only be edited by an administrator."
            )

        previous_address = business.address
        previous_sub_city_id = business.sub_city_id
        previous_status = business.status

        data = serializer.validated_data
        address_changed = (
            "address" in data and data["address"] != previous_address
        ) or ("sub_city" in data and data["sub_city"].id != previous_sub_city_id)

        explicit_coords = (
            data.get("location") is not None
            or (data.get("latitude") is not None and data.get("longitude") is not None)
        )

        save_kwargs = {}
        if address_changed and not explicit_coords:
            target_address = data.get("address", previous_address)
            target_sub_city = data.get("sub_city", business.sub_city)
            coordinates = geocode(build_geocoding_query(target_address, target_sub_city))
            if coordinates:
                latitude, longitude = coordinates
                save_kwargs["location"] = Point(longitude, latitude, srid=4326)
            else:
                save_kwargs["location"] = None

        resubmitted = previous_status == "rejected" and not is_admin_user(self.request.user)
        if resubmitted:
            save_kwargs["status"] = "pending"
            save_kwargs["rejection_reason"] = ""

        updated = serializer.save(**save_kwargs)
        if resubmitted:
            notify_listing("listing_submitted", updated)


class BusinessApprovalView(generics.UpdateAPIView):
    serializer_class = BusinessSerializer
    permission_classes = [IsAdminRole]
    queryset = Business.objects.all()

    def perform_update(self, serializer):
        changed = serializer.instance.status != "approved"
        business = serializer.save(status="approved", rejection_reason="")
        if changed:  # a second click must not send a second e-mail
            notify_listing("listing_approved", business)


class BusinessRejectionView(generics.UpdateAPIView):
    serializer_class = BusinessSerializer
    permission_classes = [IsAdminRole]
    queryset = Business.objects.all()

    def perform_update(self, serializer):
        rejection = BusinessRejectionSerializer(data=self.request.data)
        rejection.is_valid(raise_exception=True)
        reason = rejection.validated_data["reason"]

        changed = (
            serializer.instance.status != "rejected"
            or serializer.instance.rejection_reason != reason
        )
        business = serializer.save(status="rejected", rejection_reason=reason)
        if changed:
            notify_listing("listing_rejected", business, reason)

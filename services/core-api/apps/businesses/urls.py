from django.urls import path

from .views import (
    BusinessApprovalView,
    BusinessDetailView,
    BusinessListCreateView,
    BusinessRejectionView,
    CategoryListView,
    PublicBusinessDetailView,
    PublicBusinessListView,
    SubCityListView,
)

urlpatterns = [
    path("public/", PublicBusinessListView.as_view(), name="business-public-list"),
    path("public/<int:pk>/", PublicBusinessDetailView.as_view(), name="business-public-detail"),
    path("categories/", CategoryListView.as_view(), name="business-categories"),
    path("sub-cities/", SubCityListView.as_view(), name="business-sub-cities"),
    path("", BusinessListCreateView.as_view(), name="business-list-create"),
    path("<int:pk>/", BusinessDetailView.as_view(), name="business-detail"),
    path("<int:pk>/approve/", BusinessApprovalView.as_view(), name="business-approve"),
    path("<int:pk>/reject/", BusinessRejectionView.as_view(), name="business-reject"),
]

import csv
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.gis.geos import Point
from django.core.management.base import BaseCommand
from django.db import transaction

from apps.businesses.models import Business, Category, Region, SubCity

DEFAULT_CSV_PATHS = (
    Path(settings.BASE_DIR).parent.parent / "data" / "sample" / "businesses.csv",
    Path(settings.BASE_DIR) / "data" / "sample" / "businesses.csv",
)


def resolve_sample_csv(csv_path=None) -> Path:
    if csv_path:
        return Path(csv_path)
    for candidate in DEFAULT_CSV_PATHS:
        if candidate.exists():
            return candidate
    return DEFAULT_CSV_PATHS[0]


def seed_businesses_from_csv(csv_path=None) -> dict[str, int]:
    path = resolve_sample_csv(csv_path)
    if not path.exists():
        raise FileNotFoundError(f"Sample CSV not found: {path}")

    with path.open("r", encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))

    User = get_user_model()
    with transaction.atomic():
        owner, _ = User.objects.get_or_create(
            username="directory-seed",
            defaults={
                "email": "seed@directory.example.et",
                "is_active": True,
            },
        )
        created_count = 0
        updated_count = 0

        for row in rows:
            name = (row.get("name") or "").strip()
            if not name:
                continue
            region_name = (row.get("region") or "Addis Ababa").strip()
            sub_city_name = (row.get("sub_city") or "Bole").strip()
            category_name = (row.get("category") or "General").strip()

            region, _ = Region.objects.get_or_create(name=region_name)
            sub_city, _ = SubCity.objects.get_or_create(
                name=sub_city_name,
                region=region,
            )
            category, _ = Category.objects.get_or_create(name=category_name)

            lat = row.get("latitude")
            lng = row.get("longitude")
            location = (
                Point(float(lng), float(lat), srid=4326)
                if lat not in (None, "") and lng not in (None, "")
                else None
            )

            status_value = (row.get("status") or "pending").strip().lower()
            if status_value not in {"pending", "approved", "rejected"}:
                status_value = "pending"

            _, created = Business.objects.update_or_create(
                name=name,
                sub_city=sub_city,
                defaults={
                    "category": category,
                    "owner": owner,
                    "address": (row.get("address") or "").strip(),
                    "phone": (row.get("phone") or "").strip(),
                    "location": location,
                    "status": status_value,
                },
            )
            if created:
                created_count += 1
            else:
                updated_count += 1

    return {"created": created_count, "updated": updated_count, "total": len(rows)}


class Command(BaseCommand):
    help = "Idempotently seed sample Ethiopian businesses from CSV."

    def add_arguments(self, parser):
        parser.add_argument(
            "--csv",
            dest="csv_path",
            default=None,
            help="Optional path to sample businesses CSV file.",
        )

    def handle(self, *args, **options):
        summary = seed_businesses_from_csv(options.get("csv_path"))
        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded {summary['total']} rows "
                f"(created={summary['created']}, updated={summary['updated']})."
            )
        )

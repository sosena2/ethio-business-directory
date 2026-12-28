"""Idempotent sample business importer backed by Django's seed_businesses command."""

import os
from pathlib import Path
import sys

REPO_ROOT = Path(__file__).resolve().parent.parent
CORE_API_DIR = REPO_ROOT / "services" / "core-api"
SAMPLE_CSV = REPO_ROOT / "data" / "sample" / "businesses.csv"


def main():
    if str(CORE_API_DIR) not in sys.path:
        sys.path.insert(0, str(CORE_API_DIR))
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.dev")

    import django

    django.setup()
    from apps.businesses.management.commands.seed_businesses import (
        seed_businesses_from_csv,
    )

    summary = seed_businesses_from_csv(SAMPLE_CSV)
    print(
        f"Seeded {summary['total']} sample businesses from {SAMPLE_CSV} "
        f"(created={summary['created']}, updated={summary['updated']})"
    )


if __name__ == "__main__":
    main()

from django.core.management.base import BaseCommand

from apps.businesses.events import dispatch_pending_outbox_events


class Command(BaseCommand):
    help = "Dispatch pending outbox notification events to RabbitMQ."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=50)

    def handle(self, *args, **options):
        result = dispatch_pending_outbox_events(limit=options["limit"])
        self.stdout.write(
            f"Processed {result['processed']} outbox events "
            f"(sent={result['sent']}, deferred={result['deferred']})."
        )

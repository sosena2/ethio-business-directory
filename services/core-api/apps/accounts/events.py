import json
import logging
import os
import threading
from urllib.request import urlopen
import pika
from django.db import transaction

log = logging.getLogger("core_api.events")

EXCHANGE = "business.events"
EVENT_EMAIL_OTP = "email_otp_requested"

def wake_notification_service():
    """Wake the sleeping notification service without delaying the user."""
    url = os.getenv("NOTIFICATION_WAKE_URL")
    if not url:
        return

    def ping():
        try:
            with urlopen(url, timeout=90):
                pass
        except Exception as exc:
            log.warning("could not wake notification service (%s)", type(exc).__name__)

    threading.Thread(target=ping, daemon=True).start()

def publish_otp_event(recipient, username, code, expires_in_minutes):
    wake_notification_service()
    body = {
        "event": EVENT_EMAIL_OTP,
        "recipient": recipient,
        "data": {
            "username": username,
            "code": code,
            "expires_in_minutes": expires_in_minutes,
        },
    }
    try:
        params = pika.URLParameters(
            os.getenv("RABBITMQ_URL", "amqp://guest:guest@rabbitmq:5672/"))
        params.socket_timeout = 5
        params.blocked_connection_timeout = 5
        connection = pika.BlockingConnection(params)
        try:
            channel = connection.channel()
            channel.exchange_declare(exchange=EXCHANGE, exchange_type="topic", durable=True)
            channel.basic_publish(
                exchange=EXCHANGE,
                routing_key=EVENT_EMAIL_OTP,
                body=json.dumps(body),
                properties=pika.BasicProperties(
                    content_type="application/json", delivery_mode=2),
            )
        finally:
            connection.close()
        log.info("published %s", EVENT_EMAIL_OTP) 
    except Exception:
        log.exception("could not publish %s", EVENT_EMAIL_OTP)


def notify_email_otp(user, code, expires_in_minutes):
    recipient, username = user.email, user.username
    if not recipient:
        log.warning("user %s has no e-mail; verification code not sent", user.pk)
        return
    transaction.on_commit(lambda: publish_otp_event(
        recipient, username, code, expires_in_minutes))
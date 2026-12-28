#!/bin/sh
set -e
python manage.py migrate --noinput
( while true; do python manage.py flush_outbox || true; sleep 30; done ) &
exec gunicorn config.wsgi:application --bind 0.0.0.0:${PORT:-10000} --workers 1 --threads 4 --timeout 120
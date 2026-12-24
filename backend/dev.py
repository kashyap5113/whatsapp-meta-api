"""
Runs the whole backend without Docker: embedded PostgreSQL, the API and the scheduler.

    .venv/Scripts/python dev.py

Tasks run inside the request instead of RabbitMQ and Celery. Use Docker Compose for the real thing.
"""

import os
import threading
import time

os.environ.setdefault("DEBUG", "1")
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
os.environ.setdefault("NUM_PROXIES", "0")

DEMO_EMAIL, DEMO_PASSWORD = "maya@example.com", "relay-demo-2026"


def scheduler():
    from django.db import close_old_connections

    from whatsapp.tasks import launch_due_campaigns

    while True:
        close_old_connections()
        try:
            launch_due_campaigns()
        except Exception as e:
            print("scheduler:", e)
        time.sleep(30)


if __name__ == "__main__":
    server = None
    if "DATABASE_URL" not in os.environ:
        import devdb

        server = devdb.start()

    import django
    from django.core.management import call_command

    django.setup()
    call_command("migrate", verbosity=0)
    from core.models import Workspace

    if not Workspace.objects.filter(is_demo=True).exists():
        call_command("seed_demo", email=DEMO_EMAIL, password=DEMO_PASSWORD)
    print(f"\nDemo sign-in (local only): {DEMO_EMAIL} / {DEMO_PASSWORD}\nAPI docs: http://localhost:8000/api/docs\n")
    threading.Thread(target=scheduler, daemon=True).start()

    import uvicorn

    uvicorn.run("config.asgi:application", host="127.0.0.1", port=int(os.environ.get("PORT", "8000")), log_level="info", lifespan="off")

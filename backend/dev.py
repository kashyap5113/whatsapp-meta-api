"""
Runs the whole backend without Docker: embedded PostgreSQL, the API and the scheduler.

    .venv/Scripts/python dev.py
    .venv/Scripts/python dev.py --webhooks   # also receives replies and delivery status from Meta

Tasks run inside the request instead of RabbitMQ and Celery. Use Docker Compose for the real thing.
"""

import os
import socket
import sys
import threading
import time

os.environ.setdefault("DEBUG", "1")
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
os.environ.setdefault("NUM_PROXIES", "0")
# Lets other devices on the same network use the app through this computer's address.
LAN = [f"http://{ip}:3000" for ip in socket.gethostbyname_ex(socket.gethostname())[2] if not ip.startswith("127.")]
os.environ.setdefault("CSRF_TRUSTED_ORIGINS", ",".join(LAN))

DEMO_EMAIL = "maya@example.com"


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

    # Set these in backend/.env to choose your own local sign-in. They apply when the demo data is created.
    username, password = os.environ.get("DEMO_USERNAME"), os.environ.get("DEMO_PASSWORD") or "relay-demo-2026"

    if not Workspace.objects.exists():
        call_command("seed_demo", email=DEMO_EMAIL, password=password, username=username)
    print(f"\nDemo sign-in (local only): {username or DEMO_EMAIL} / {password}\nOn this network: {', '.join(LAN) or 'no network found'}\nAPI docs: http://localhost:8000/api/docs\n")
    threading.Thread(target=scheduler, daemon=True).start()

    import uvicorn

    port = int(os.environ.get("PORT", "8000"))
    if "--webhooks" in sys.argv[1:]:
        import devtunnel

        devtunnel.start(port)

    uvicorn.run("config.asgi:application", host="127.0.0.1", port=port, log_level="info", lifespan="off")

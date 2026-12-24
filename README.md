# Relay

WhatsApp Business management: inbox, contacts, templates, campaigns, automations and analytics, on Meta's WhatsApp Cloud API.

| Folder | What it is |
|---|---|
| `frontend/` | Next.js, Tailwind, TanStack Query and Table, Zustand, ECharts, React Flow |
| `backend/` | Django, DRF, Channels, Celery |
| `deploy/` | Docker Compose, Nginx, Let's Encrypt, Prometheus, Grafana, Loki |


## Run it on your computer

Needs Python 3.12 and Node 22. Docker is not needed: a small PostgreSQL is included for local use.

```bash
cd backend
python -m venv .venv
.venv/Scripts/pip install -r requirements-dev.txt   # macOS and Linux: .venv/bin/pip
.venv/Scripts/python dev.py
```

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:3000 and sign in with `maya@example.com` / `relay-demo-2026`. This account exists only in the local demo. API docs: http://localhost:8000/api/docs

Locally, background tasks run inside the request instead of through RabbitMQ and Celery. To use Meta or Razorpay locally, copy `backend/.env.example` to `backend/.env`, set `DEBUG=1`, delete the lines under "Data services", and fill in the keys. Meta can only reach your webhook through a public HTTPS address, such as a tunnel.

## Tests

```bash
cd backend && .venv/Scripts/python -m pytest && .venv/Scripts/ruff check .
cd frontend && npm run typecheck && npm run build && npm run test:e2e
```

The tests never call Meta or Razorpay. Backend tests use stand-in responses.

## Put it on a server

Needs a Linux server with Docker, ports 80 and 443 open, and a domain that points to it. 4 GB of memory is a sensible start.

```bash
cp deploy/.env.example deploy/.env    # then fill it in
cd deploy && sh init-cert.sh          # first HTTPS certificate, then starts everything
docker compose up -d --build          # later updates
docker compose --profile monitoring up -d   # adds Prometheus, Grafana and Loki
```

Set `GRAFANA_PASSWORD` before you start monitoring. Grafana is only reachable from the server itself: `ssh -L 3001:localhost:3001 user@server`, then http://localhost:3001.

Back up the database every day, and keep a copy of `FIELD_ENCRYPTION_KEY` somewhere else:

```bash
docker compose exec -T postgres pg_dump -U relay -Fc relay > relay-$(date +%F).dump
```

### Meta

1. Create a Business app with the WhatsApp and Facebook Login for Business products. Onboarding other businesses needs Meta's Tech Provider approval and app review for `whatsapp_business_management` and `whatsapp_business_messaging`.
2. Create an Embedded Signup configuration. Put its ID in `META_CONFIG_ID`, and add your domain to the app's allowed domains.
3. Set the webhook URL to `https://your-domain/api/webhooks/whatsapp`, with the same text as `META_WEBHOOK_VERIFY_TOKEN`. Subscribe to `messages`, `message_template_status_update` and `phone_number_quality_update`.
4. Fill in the `META_` values and restart. **Connect WhatsApp Account** then works.

### Razorpay

Create plans in Razorpay and put their IDs in `RAZORPAY_PLAN_IDS`. Set the webhook URL to `https://your-domain/api/webhooks/razorpay`, with the same secret as `RAZORPAY_WEBHOOK_SECRET`, and turn on the subscription events.

### Deploy from GitHub

`.github/workflows/ci.yml` tests every pull request. It deploys from `main` once these are set in the repository:

- Variables: `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PATH`. The path is a folder on the server that already has `deploy/.env` and its first certificate.
- Secrets: `DEPLOY_SSH_KEY`, and `DEPLOY_KNOWN_HOSTS` (the output of `ssh-keyscan your-server`).

## Connect ERPNext, a POS or other software

Create a key in **API & Webhooks → API keys** and send it as `Authorization: Bearer <key>`. The endpoints are `/api/v1/external/messages` and `/api/v1/external/contacts`; `/api/docs` describes them.

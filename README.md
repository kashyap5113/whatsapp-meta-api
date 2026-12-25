# SkyERP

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

Open http://localhost:3000 and sign in with `maya@example.com` / `relay-demo-2026`. This account exists only in the local demo. To choose your own, set `DEMO_USERNAME` and `DEMO_PASSWORD` in `backend/.env` before the first start. API docs: http://localhost:8000/api/docs

To open it from another device on the same network, use this computer's address, which the backend prints when it starts, such as `http://192.168.0.10:3000`. Restart both if the address changes.

Locally, background tasks run inside the request instead of through RabbitMQ and Celery. To use Meta or Razorpay locally, copy `backend/.env.example` to `backend/.env`, set `DEBUG=1`, delete the lines under "Data services", and fill in the keys.

Replies, "delivered" and "read" come from Meta through a webhook, which cannot reach `localhost`. To receive them locally, install [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) and start the backend with:

```bash
.venv/Scripts/python dev.py --webhooks
```

This opens a temporary public address for the webhook only and sets it on your Meta app, which needs `META_APP_ID`, `META_APP_SECRET`, `META_GRAPH_VERSION` and `META_WEBHOOK_VERIFY_TOKEN`. It does not replace a permanent address that is already set there. Events sent while the backend is stopped may be lost.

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

To connect your own business number:

1. Create an app at https://developers.facebook.com/apps with the use case **Connect with customers through WhatsApp**. Note the WhatsApp Business account ID and the Phone Number ID from **API Setup**.
2. Put the app ID, app secret and Graph API version in the `META_` values, choose any long text for `META_WEBHOOK_VERIFY_TOKEN`, and restart.
3. In Meta's Business Settings, create a system user, assign it the app and the WhatsApp account, and generate a token with `business_management`, `whatsapp_business_management` and `whatsapp_business_messaging`.
4. In the app, open WhatsApp Accounts, choose **Connect WhatsApp Account**, and enter the two IDs and the token.
5. In the Meta app's WhatsApp configuration, set the webhook URL to `https://your-domain/api/webhooks/whatsapp`, with the same verify token. Subscribe to `messages`, `message_template_status_update` and `phone_number_quality_update`. Without this, replies and delivery status do not arrive.

To let other businesses sign in with Meta instead (Embedded Signup), you also need Meta's Tech Provider approval and app review for the two WhatsApp permissions. Create an Embedded Signup configuration, put its ID in `META_CONFIG_ID`, and add your domain to the app's allowed domains.

### Razorpay

Create plans in Razorpay and put their IDs in `RAZORPAY_PLAN_IDS`. Set the webhook URL to `https://your-domain/api/webhooks/razorpay`, with the same secret as `RAZORPAY_WEBHOOK_SECRET`, and turn on the subscription events.

### Deploy from GitHub

`.github/workflows/ci.yml` tests every pull request. It deploys from `main` once these are set in the repository:

- Variables: `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PATH`. The path is a folder on the server that already has `deploy/.env` and its first certificate.
- Secrets: `DEPLOY_SSH_KEY`, and `DEPLOY_KNOWN_HOSTS` (the output of `ssh-keyscan your-server`).

## Connect ERPNext, a POS or other software

Create a key in **API & Webhooks → API keys** and send it as `Authorization: Bearer <key>`. The endpoints are `/api/v1/external/messages` and `/api/v1/external/contacts`; `/api/docs` describes them.

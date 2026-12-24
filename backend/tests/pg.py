"""Loaded before Django settings. Uses DATABASE_URL when CI provides one."""

import os

os.environ.update(
    DEBUG="1", META_APP_ID="1", META_APP_SECRET="app-secret", META_GRAPH_VERSION="v99.0", META_WEBHOOK_VERIFY_TOKEN="verify-me",
    RAZORPAY_KEY_ID="rzp_test", RAZORPAY_KEY_SECRET="rzp-secret", RAZORPAY_WEBHOOK_SECRET="rzp-hook", RAZORPAY_PLAN_IDS="plan_1",
    RABBITMQ_URL="", VALKEY_URL="", S3_BUCKET="", SENTRY_DSN="", EMAIL_HOST="",
)
if "DATABASE_URL" not in os.environ:
    import devdb

    server = devdb.start()

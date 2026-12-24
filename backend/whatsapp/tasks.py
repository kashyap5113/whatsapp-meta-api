import logging
from datetime import timedelta

from celery import shared_task
from django.db import transaction
from django.utils import timezone

from crm.models import Message

from . import services
from .meta import MetaError
from .models import Campaign, CampaignRecipient, WebhookEvent, WhatsAppAccount

log = logging.getLogger(__name__)
STUCK = timedelta(minutes=15)


@shared_task(bind=True, max_retries=8, rate_limit="40/s")
def deliver_message(self, message_id: str):
    retry = services.deliver(message_id)
    if retry and self.request.retries < self.max_retries and not self.request.is_eager:
        raise self.retry(countdown=min(2**self.request.retries * 5, 600))
    if retry:
        Message.objects.filter(pk=message_id, status="queued").update(status="failed", error="Meta is busy. Try again later.", status_at=timezone.now())
    campaign_id = Message.objects.filter(pk=message_id).values_list("campaign_id", flat=True).first()
    if campaign_id:
        services.finish_if_done(campaign_id)


@shared_task
def send_recipient(recipient_id: str):
    if message_id := services.send_to_recipient(recipient_id):
        deliver_message.delay(message_id)
    else:
        # A skipped recipient can be the last one.
        services.finish_if_done(CampaignRecipient.objects.values_list("campaign_id", flat=True).get(pk=recipient_id))


def send_recipients(campaign_id):
    """Also used to resume: recipients that were already handled are not pending."""
    c = Campaign.objects.get(pk=campaign_id)
    for pk in c.recipients.filter(status="pending").values_list("pk", flat=True).iterator():
        send_recipient.delay(str(pk))


@shared_task
def run_campaign(campaign_id: str):
    services.start_campaign(campaign_id)


@shared_task
def launch_due_campaigns():
    with transaction.atomic():
        due = list(
            Campaign.objects.select_for_update(skip_locked=True)
            .filter(status="scheduled", scheduled_at__lte=timezone.now())
            .values_list("pk", flat=True)[:100]
        )
        Campaign.objects.filter(pk__in=due).update(status="running")
    for pk in due:
        run_campaign.delay(str(pk))


@shared_task(bind=True, max_retries=3)
def process_webhook(self, event_id: str):
    last_try = self.request.is_eager or self.request.retries >= self.max_retries
    try:
        services.process_event(event_id, strict=not last_try)
    except services.UnknownMessage as e:
        # Meta can report a status before we have saved the id of the message we just sent.
        raise self.retry(exc=e, countdown=10) from e
    except Exception as e:
        WebhookEvent.objects.filter(pk=event_id).update(processed_at=timezone.now(), error=type(e).__name__)
        log.exception("webhook_failed", extra={"event_id": event_id})


@shared_task(bind=True, max_retries=5)
def download_media(self, message_id: str, account_id: str, media_id: str, filename: str):
    try:
        services.attach_media(message_id, account_id, media_id, filename)
    except MetaError as e:
        if e.retryable and not self.request.is_eager:
            raise self.retry(exc=e, countdown=30) from e
        log.warning("media_download_failed", extra={"message_id": message_id})


@shared_task
def sync_account_templates(account_id: str):
    services.sync_templates(WhatsAppAccount.objects.select_related("workspace").get(pk=account_id))


@shared_task
def sync_all_templates():
    for pk in WhatsAppAccount.objects.filter(is_default=True).values_list("pk", flat=True):
        sync_account_templates.delay(str(pk))


@shared_task
def requeue_stuck():
    """Recovers work whose task was lost, for example when the broker was down."""
    old = timezone.now() - STUCK
    for pk in WebhookEvent.objects.filter(processed_at=None, created_at__lt=old).values_list("pk", flat=True)[:500]:
        process_webhook.delay(str(pk))
    for pk in Campaign.objects.filter(status="running", started_at=None, created_at__lt=old).values_list("pk", flat=True):
        run_campaign.delay(str(pk))
    stalled = Campaign.objects.filter(status="running", started_at__lt=old, recipients__status="pending").distinct()
    for c in stalled:
        if not c.recipients.filter(claimed_at__gte=old).exists():
            send_recipients(c.pk)
    for pk in Message.objects.filter(status="queued", created_at__lt=old).values_list("pk", flat=True)[:500]:
        deliver_message.delay(str(pk))
    # The outcome is unknown, so this must not be sent again.
    stuck = Message.objects.filter(status="sending", status_at__lt=old)
    campaigns = set(stuck.exclude(campaign=None).values_list("campaign_id", flat=True))
    stuck.update(status="failed", error="Sending was interrupted. The message may have arrived.", status_at=timezone.now())
    for pk in campaigns:
        services.finish_if_done(pk)

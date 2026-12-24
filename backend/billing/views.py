import json
import logging
from datetime import UTC, datetime

from django.conf import settings
from django.core.cache import cache
from django.http import HttpResponse, HttpResponseBadRequest, HttpResponseForbidden
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST
from drf_spectacular.utils import extend_schema
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from core.errors import Conflict
from core.realtime import broadcast

from .models import Subscription
from .razorpay import call, configured, valid_signature

log = logging.getLogger(__name__)
LIVE = {"authenticated", "active", "pending", "halted"}


def plans() -> list[dict]:
    """Names and prices come from Razorpay, so they cannot drift from what is charged."""
    if not configured():
        return []
    out = cache.get("razorpay-plans")
    if out is None:
        out = []
        for plan_id in settings.RAZORPAY_PLAN_IDS:
            p = call("GET", f"plans/{plan_id}")
            item = p["item"]
            out.append({"id": p["id"], "name": item["name"], "description": item.get("description") or "", "amount": item["amount"] / 100, "currency": item["currency"], "period": p["period"], "interval": p["interval"]})
        cache.set("razorpay-plans", out, 600)
    return out


def apply(sub: Subscription, data: dict) -> None:
    sub.status = data.get("status", sub.status)
    if data.get("current_end"):
        sub.current_end = datetime.fromtimestamp(data["current_end"], UTC)
    sub.save()
    broadcast(sub.workspace_id, "billing")


class BillingView(APIView):
    read_permissions = ("integrations",)
    write_permission = "integrations"

    @extend_schema(responses=dict)
    def get(self, request):
        sub = Subscription.objects.filter(workspace=request.user.workspace).first()
        return Response({
            "configured": configured() and bool(settings.RAZORPAY_PLAN_IDS),
            "keyId": settings.RAZORPAY_KEY_ID,
            "plans": plans(),
            "subscription": sub and {"planId": sub.plan_id, "planName": sub.plan_name, "status": sub.status, "currentEnd": sub.current_end, "cancelAtEnd": sub.cancel_at_end},
        })

    @extend_schema(request=dict, responses=dict)
    def post(self, request):
        """Starts a subscription. The customer then pays in Razorpay Checkout."""
        plan = next((p for p in plans() if p["id"] == request.data.get("planId")), None)
        if not plan:
            raise ValidationError({"planId": "Choose a plan."})
        ws = request.user.workspace
        current = Subscription.objects.filter(workspace=ws).first()
        if current and current.status in LIVE and not current.cancel_at_end:
            raise Conflict("You already have a subscription. Cancel it before you change plans.")
        count = {"daily": 365, "weekly": 520, "monthly": 120, "yearly": 10}.get(plan["period"], 12)
        data = call("POST", "subscriptions", json={"plan_id": plan["id"], "total_count": count, "customer_notify": 1, "notes": {"workspace": str(ws.pk)}})
        Subscription.objects.update_or_create(
            workspace=ws,
            defaults={"razorpay_id": data["id"], "plan_id": plan["id"], "plan_name": plan["name"], "status": data["status"], "cancel_at_end": False, "current_end": None},
        )
        return Response({"subscriptionId": data["id"], "keyId": settings.RAZORPAY_KEY_ID, "name": plan["name"]}, status=201)

    @extend_schema(responses=dict)
    def delete(self, request):
        """Cancels at the end of the period that is already paid for."""
        sub = Subscription.objects.filter(workspace=request.user.workspace, status__in=LIVE).first()
        if not sub:
            raise Conflict("There is no active subscription.")
        data = call("POST", f"subscriptions/{sub.razorpay_id}/cancel", json={"cancel_at_cycle_end": 1})
        sub.cancel_at_end = True
        apply(sub, data)
        return Response(status=204)


class VerifyPaymentView(APIView):
    write_permission = "integrations"

    @extend_schema(request=dict, responses=dict)
    def post(self, request):
        """Checkout reports success in the browser. The signature proves it came from Razorpay."""
        sub = Subscription.objects.filter(workspace=request.user.workspace).first()
        payment = str(request.data.get("razorpay_payment_id", ""))
        signature = str(request.data.get("razorpay_signature", ""))
        if not sub or not valid_signature(settings.RAZORPAY_KEY_SECRET, f"{payment}|{sub.razorpay_id}".encode(), signature):
            raise ValidationError("This payment could not be verified.")
        apply(sub, call("GET", f"subscriptions/{sub.razorpay_id}"))
        return Response({"status": sub.status})


@csrf_exempt
@require_POST
def razorpay_webhook(request):
    if not valid_signature(settings.RAZORPAY_WEBHOOK_SECRET, request.body, request.headers.get("X-Razorpay-Signature", "")):
        return HttpResponseForbidden()
    try:
        entity = json.loads(request.body)["payload"].get("subscription", {}).get("entity")
    except (ValueError, KeyError, AttributeError):
        return HttpResponseBadRequest()
    sub = Subscription.objects.filter(razorpay_id=entity["id"]).first() if entity else None
    if sub:
        # Events can arrive out of order, so read the current state instead of trusting the event.
        apply(sub, call("GET", f"subscriptions/{sub.razorpay_id}"))
    return HttpResponse("ok")

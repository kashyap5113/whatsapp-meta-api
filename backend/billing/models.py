from django.db import models

from core.models import BaseModel, Workspace


class Subscription(BaseModel):
    """Mirrors a Razorpay subscription. Razorpay is the source of truth for its status."""

    workspace = models.OneToOneField(Workspace, on_delete=models.CASCADE, related_name="subscription")
    razorpay_id = models.CharField(max_length=60, unique=True)
    plan_id = models.CharField(max_length=60)
    plan_name = models.CharField(max_length=120, blank=True)
    status = models.CharField(max_length=20, default="created")
    current_end = models.DateTimeField(null=True, blank=True)
    cancel_at_end = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

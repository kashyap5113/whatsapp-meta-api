from django.db import models

from core.models import WorkspaceModel


class Automation(WorkspaceModel):
    """
    A flow drawn in the builder:
      nodes  [{"id", "type": "trigger|condition|action", "position": {"x", "y"}, "data": {...}}]
      edges  [{"id", "source", "target", "sourceHandle": "yes" | "no" | null}]
    """

    name = models.CharField(max_length=120)
    nodes = models.JSONField(default=list)
    edges = models.JSONField(default=list)
    active = models.BooleanField(default=False)
    runs = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["created_at"]

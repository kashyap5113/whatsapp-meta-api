from rest_framework import serializers

from core.api import CamelModelSerializer, WorkspaceViewSet
from core.models import User
from core.realtime import broadcast

from .models import Automation

TRIGGERS = {"keyword", "faq", "welcome", "business_hours", "fallback"}
CONDITIONS = {"in_hours", "out_of_hours", "has_tag"}
ACTIONS = {"reply", "assign", "tag"}


class PositionSerializer(serializers.Serializer):
    x = serializers.FloatField()
    y = serializers.FloatField()


class NodeSerializer(serializers.Serializer):
    id = serializers.CharField(max_length=60)
    type = serializers.ChoiceField(choices=["trigger", "condition", "action"])
    position = PositionSerializer()
    data = serializers.DictField()

    def validate(self, node):
        raw = node["data"]
        kind, value = str(raw.get("kind", "")), str(raw.get("value", "")).strip()
        if node["type"] == "trigger":
            if kind not in TRIGGERS:
                raise serializers.ValidationError("Choose a trigger.")
            words = raw.get("keywords")
            words = [str(w).strip()[:60] for w in words if str(w).strip()][:50] if isinstance(words, list) else []
            if kind in {"keyword", "faq"} and not words:
                raise serializers.ValidationError("Add at least one keyword.")
            data = {"kind": kind, "keywords": words, "match": "exact" if raw.get("match") == "exact" else "contains"}
        elif node["type"] == "condition":
            if kind not in CONDITIONS or (kind == "has_tag" and not value):
                raise serializers.ValidationError("Finish setting up the condition.")
            data = {"kind": kind, "value": value[:40]}
        else:
            if kind not in ACTIONS or not value:
                raise serializers.ValidationError("Finish setting up the action.")
            data = {"kind": kind, "value": value[: 4096 if kind == "reply" else 40]}
        return {"id": node["id"], "type": node["type"], "position": dict(node["position"]), "data": data}


class EdgeSerializer(serializers.Serializer):
    id = serializers.CharField(max_length=140)
    source = serializers.CharField(max_length=60)
    target = serializers.CharField(max_length=60)
    sourceHandle = serializers.ChoiceField(choices=["yes", "no"], allow_null=True, required=False, default=None)


class AutomationSerializer(CamelModelSerializer):
    nodes = NodeSerializer(many=True)
    edges = EdgeSerializer(many=True)

    class Meta:
        model = Automation
        fields = ["id", "name", "nodes", "edges", "active", "runs", "updated_at"]
        read_only_fields = ["runs"]

    def validate(self, data):
        if "nodes" not in data and "edges" not in data:
            return data
        nodes = data.get("nodes", getattr(self.instance, "nodes", []))
        edges = [dict(e) for e in data.get("edges", getattr(self.instance, "edges", []))]
        ids = {n["id"]: n for n in nodes}
        if len(ids) != len(nodes) or len(nodes) > 30:
            raise serializers.ValidationError({"nodes": "Use up to 30 steps."})
        triggers = [n for n in nodes if n["type"] == "trigger"]
        if len(triggers) != 1:
            raise serializers.ValidationError({"nodes": "A flow needs one trigger."})
        for e in edges:
            if e["source"] not in ids or e["target"] not in ids or ids[e["target"]]["type"] == "trigger":
                raise serializers.ValidationError({"edges": "A connection is broken."})
            if ids[e["source"]]["type"] == "condition" and not e["sourceHandle"]:
                raise serializers.ValidationError({"edges": "Connect conditions from Yes or No."})
        seen, queue = set(), [triggers[0]["id"]]
        while queue:
            current = queue.pop()
            if current not in seen:
                seen.add(current)
                queue += [e["target"] for e in edges if e["source"] == current]
        if not any(ids[i]["type"] == "action" for i in seen):
            raise serializers.ValidationError({"nodes": "Connect the trigger to at least one action."})
        if seen != set(ids):
            raise serializers.ValidationError({"nodes": "Connect every step, or remove the ones you do not need."})
        workspace = self.context["request"].user.workspace
        people = {n["data"]["value"] for n in nodes if n["type"] == "action" and n["data"]["kind"] == "assign"}
        known = {str(pk) for pk in User.objects.filter(workspace=workspace).values_list("pk", flat=True)}
        if not people <= known:
            raise serializers.ValidationError({"nodes": "Choose a team member to assign."})
        data["edges"] = edges
        return data


class AutomationViewSet(WorkspaceViewSet):
    model = Automation
    serializer_class = AutomationSerializer
    read_permissions = ("automations",)
    write_permission = "automations"

    def perform_create(self, serializer):
        super().perform_create(serializer)
        broadcast(self.workspace.pk, "automations")

    def perform_update(self, serializer):
        serializer.save()
        broadcast(self.workspace.pk, "automations")

    def perform_destroy(self, instance):
        instance.delete()
        broadcast(self.workspace.pk, "automations")

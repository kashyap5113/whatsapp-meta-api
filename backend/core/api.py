"""Shared building blocks for workspace-scoped, camelCase APIs."""

import re

from rest_framework import mixins, serializers, viewsets
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response


def camel(name: str) -> str:
    return re.sub(r"_([a-z0-9])", lambda m: m.group(1).upper(), name)


class CamelModelSerializer(serializers.ModelSerializer):
    """Exposes snake_case model fields as camelCase. JSON values are left alone."""

    def get_fields(self):
        fields = {}
        for name, field in super().get_fields().items():
            key = camel(name)
            if isinstance(field, serializers.SerializerMethodField) and field.method_name is None:
                field.method_name = f"get_{name}"
            if key != name and field.source is None:
                field.source = name
                # Keep the constructor arguments in step, since DRF deep-copies fields from them.
                field._kwargs["source"] = name
            fields[key] = field
        return fields


class ScopedPK(serializers.PrimaryKeyRelatedField):
    """A foreign key that can only point at rows in the caller's workspace."""

    def get_queryset(self):
        return super().get_queryset().filter(workspace=self.context["request"].user.workspace)


class Pagination(PageNumberPagination):
    page_size = 25
    page_size_query_param = "pageSize"
    max_page_size = 100

    def get_paginated_response(self, data):
        return Response({"count": self.page.paginator.count, "results": data})

    def get_paginated_response_schema(self, schema):
        return {"type": "object", "required": ["count", "results"], "properties": {"count": {"type": "integer"}, "results": schema}}


class WorkspaceMixin:
    model = None

    @property
    def workspace(self):
        return self.request.user.workspace

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return self.model.objects.none()
        return self.model.objects.filter(workspace=self.workspace)

    def perform_create(self, serializer):
        serializer.save(workspace=self.workspace)


class WorkspaceViewSet(WorkspaceMixin, viewsets.ModelViewSet):
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]


class ReadOnlyWorkspaceViewSet(WorkspaceMixin, mixins.ListModelMixin, viewsets.GenericViewSet):
    pass

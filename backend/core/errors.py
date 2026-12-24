from rest_framework import status
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.views import exception_handler


class NotConnected(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_code = "not_connected"
    default_detail = "No WhatsApp account is connected."


class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_code = "conflict"


class UpstreamError(APIException):
    status_code = status.HTTP_502_BAD_GATEWAY
    default_code = "upstream"


def _first(detail):
    while isinstance(detail, (list, dict)) and detail:
        detail = next(iter(detail.values())) if isinstance(detail, dict) else detail[0]
    return str(detail) if detail else "Something went wrong."


def handler(exc, context):
    """Every error has the shape {code, message, fields?}."""
    response = exception_handler(exc, context)
    if response is None:
        return None
    if isinstance(exc, ValidationError):
        fields = {k: _first(v) for k, v in exc.detail.items()} if isinstance(exc.detail, dict) else {}
        response.data = {"code": "invalid", "message": _first(exc.detail), "fields": fields}
    else:
        detail = response.data.get("detail", "") if isinstance(response.data, dict) else response.data
        response.data = {"code": getattr(detail, "code", "error"), "message": _first(detail)}
    return response

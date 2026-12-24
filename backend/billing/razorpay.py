import hashlib
import hmac

import httpx
from django.conf import settings

from core.errors import UpstreamError

API = "https://api.razorpay.com/v1"


def configured() -> bool:
    return bool(settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET)


def call(method: str, path: str, **kwargs) -> dict:
    try:
        res = httpx.request(method, f"{API}/{path}", auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET), timeout=20, **kwargs)
        body = res.json()
    except (httpx.HTTPError, ValueError) as e:
        raise UpstreamError("Could not reach Razorpay.") from e
    if not res.is_success:
        raise UpstreamError((body.get("error") or {}).get("description") or "Razorpay returned an error.")
    return body


def valid_signature(secret: str, payload: bytes, signature: str) -> bool:
    if not secret:
        return False
    return hmac.compare_digest(hmac.new(secret.encode(), payload, hashlib.sha256).hexdigest().encode(), signature.encode())

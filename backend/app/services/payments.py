import hashlib
import hmac

import httpx

from app.core.config import settings
from app.core.errors import AppError

API_URL = "https://api.razorpay.com/v1/orders"


def enabled() -> bool:
    return bool(settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET)


def create_order(amount: int, receipt: str) -> str:
    if not enabled():
        raise AppError(409, "PAYMENT_UNAVAILABLE", "Online payment isn't set up. Choose cash on delivery.")
    body = {"amount": amount * 100, "currency": "INR", "receipt": receipt}
    try:
        res = httpx.post(API_URL, json=body, auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET), timeout=15)
        res.raise_for_status()
        return res.json()["id"]
    except (httpx.HTTPError, KeyError, ValueError) as err:
        raise AppError(502, "PAYMENT_ERROR", "We couldn't start the payment. Please try again.") from err


def valid_signature(order_id: str, payment_id: str, signature: str) -> bool:
    message = f"{order_id}|{payment_id}".encode()
    expected = hmac.new(settings.RAZORPAY_KEY_SECRET.encode(), message, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)

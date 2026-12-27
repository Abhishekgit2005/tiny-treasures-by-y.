"""Payment provider abstraction.

Online payment today works like this (no gateway account needed):

1. The customer places the order. The server calculates the total and shows the owner's UPI ID.
2. The customer pays that UPI ID from any UPI app (GPay, PhonePe, Paytm...) and sends the transaction
   reference (UTR) on the order page. The order's payment status becomes `submitted`.
3. The owner checks their bank/UPI app, then marks the payment received in the dashboard. Only then
   does the order move to `confirmed`. Orders that are never paid are cancelled automatically after the
   payment window and their stock is released.

Nothing is ever marked paid automatically, and the customer can never mark their own payment as paid.

To switch to Razorpay later:

1. Add `razorpay = "razorpay"` to `PaymentMethod` (app/models/commerce.py).
2. Implement `RazorpayProvider` below: `create_payment()` creates a Razorpay order and returns its id
   (stored in `order.payment.provider_order_id`), `verify()` checks the signature the frontend sends back.
3. Register it in `PROVIDERS`. Add a `/payments/razorpay/verify` route and a webhook route that call
   `mark_payment_paid()` in app/services/orders.py.
"""
from abc import ABC, abstractmethod

from app.models import Order, Payment, PaymentMethod, PaymentStatus, StoreSettings


class PaymentProvider(ABC):
    method: PaymentMethod

    @abstractmethod
    async def create_payment(self, order: Order) -> Payment:
        """Return the initial Payment sub-document for a new order."""


class UpiManual(PaymentProvider):
    method = PaymentMethod.upi

    async def create_payment(self, order: Order) -> Payment:
        return Payment(method=PaymentMethod.upi, status=PaymentStatus.pending, provider="upi_manual")


PROVIDERS: dict[PaymentMethod, PaymentProvider] = {PaymentMethod.upi: UpiManual()}


def get_provider(method: PaymentMethod) -> PaymentProvider:
    return PROVIDERS[method]


def payments_ready(settings: StoreSettings) -> bool:
    return bool(settings.upi_id and settings.upi_id.strip())

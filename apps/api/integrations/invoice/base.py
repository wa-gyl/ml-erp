from typing import Protocol


class InvoiceProvider(Protocol):
    def issue_invoice(self, *, idempotency_key: str, payload: dict) -> dict:
        raise NotImplementedError

    def cancel_invoice(self, *, idempotency_key: str, payload: dict) -> dict:
        raise NotImplementedError

    def get_invoice_status(self, *, idempotency_key: str, payload: dict) -> dict:
        raise NotImplementedError

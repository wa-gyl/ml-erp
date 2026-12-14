from typing import Protocol


class ShippingProvider(Protocol):
    def create_label(self, *, idempotency_key: str, payload: dict) -> dict:
        raise NotImplementedError

    def cancel_label(self, *, idempotency_key: str, payload: dict) -> dict:
        raise NotImplementedError

    def get_label_status(self, *, idempotency_key: str, payload: dict) -> dict:
        raise NotImplementedError

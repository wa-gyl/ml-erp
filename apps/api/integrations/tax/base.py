from typing import Protocol


class TaxProvider(Protocol):
    def calc_tax(self, *, idempotency_key: str, payload: dict) -> dict:
        raise NotImplementedError

    def submit_tax_return(self, *, idempotency_key: str, payload: dict) -> dict:
        raise NotImplementedError

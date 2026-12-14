from .base import InvoiceProvider


class FakeInvoiceProvider(InvoiceProvider):
    """沿用契约的异常行为，禁止产生外部副作用。"""

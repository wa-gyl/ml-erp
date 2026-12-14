from .base import ShippingProvider


class FakeShippingProvider(ShippingProvider):
    """沿用契约的异常行为，禁止产生外部副作用。"""

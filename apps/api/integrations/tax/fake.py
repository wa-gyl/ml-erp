from .base import TaxProvider


class FakeTaxProvider(TaxProvider):
    """沿用契约的异常行为，禁止产生外部副作用。"""

from inspect import signature
from typing import Protocol
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from psycopg.errors import UniqueViolation
from sqlalchemy import insert
from sqlalchemy.exc import IntegrityError

from app.config import settings
from app.db import engine
from app.main import app
from app.models.external_ops import ExternalOp
from integrations.invoice.base import InvoiceProvider
from integrations.invoice.fake import FakeInvoiceProvider
from integrations.shipping.base import ShippingProvider
from integrations.shipping.fake import FakeShippingProvider
from integrations.tax.base import TaxProvider
from integrations.tax.fake import FakeTaxProvider


def expected(self, *, idempotency_key: str, payload: dict) -> dict:
    raise NotImplementedError


def test_reserved_contracts(monkeypatch):
    client = TestClient(app)
    key = str(uuid4())
    contracts = [
        ("shipping", "FEATURE_SHIPPING_LABEL", ShippingProvider, FakeShippingProvider,
         ("create_label", "cancel_label", "get_label_status")),
        ("invoice", "FEATURE_INVOICE", InvoiceProvider, FakeInvoiceProvider,
         ("issue_invoice", "cancel_invoice", "get_invoice_status")),
        ("tax", "FEATURE_TAX", TaxProvider, FakeTaxProvider,
         ("calc_tax", "submit_tax_return")),
    ]
    for domain, flag, protocol, fake, methods in contracts:
        assert Protocol in protocol.__bases__
        monkeypatch.setattr(settings, flag, False)
        for method in methods:
            assert signature(getattr(protocol, method)) == signature(expected)
            assert signature(getattr(fake, method)) == signature(expected)
            with pytest.raises(NotImplementedError):
                getattr(fake(), method)(idempotency_key=key, payload={})
            response = client.post(f"/api/{domain}/{method}")
            assert response.status_code == 501
            assert response.json() == {"detail": "Feature disabled"}

    # Never commit the test operation, even if the uniqueness assertion fails.
    with engine.connect() as connection:
        statement = insert(ExternalOp).values(
            idempotency_key=key, provider="contract", op_type="create_label", payload={}
        )
        connection.execute(statement)
        with pytest.raises(IntegrityError) as error:
            connection.execute(statement.values(provider="other"))
        assert isinstance(error.value.orig, UniqueViolation)

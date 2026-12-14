from unittest.mock import Mock

import pytest

from app.ml_client.inventory import PlatformClient
from integrations.inventory.base import InventoryError, PlatformStock, WarehouseStock
from integrations.inventory.transport import WMSClient


@pytest.mark.parametrize(
    "client,raw,dto",
    [
        (
            PlatformClient,
            dict(
                location_id="A",
                item_id="MLB",
                variation_id="V",
                available_quantity=2,
                max_quantity=8,
                sold_last_week=4,
                is_active=True,
                edited_by_user=False,
                version_id="r1",
            ),
            PlatformStock(
                depot="A",
                item="MLB",
                variant="V",
                quantity=2,
                capacity=8,
                sales_7d=4,
                active=True,
                manual=False,
                revision="r1",
            ),
        ),
        (
            WMSClient,
            dict(warehouse_code="B", product_code="X", free_units=5, inbound_units=7),
            WarehouseStock(depot="B", wms_sku="X", available=5, transit=7),
        ),
    ],
)
def test_contract(client, raw, dto):
    call = Mock(side_effect=[TimeoutError(), TimeoutError(), {"rows": [raw]}])
    assert client(call).read() == [dto]
    assert call.call_count == 3
    call = Mock(side_effect=TimeoutError)
    with pytest.raises(InventoryError, match="TIMEOUT"):
        client(call).read()
    assert call.call_count == 3
    for field in raw:
        with pytest.raises(InventoryError, match="INVALID_RESPONSE"):
            client(Mock(return_value={"rows": [{k: v for k, v in raw.items() if k != field}]})).read()
    for code, reason in [(401, "AUTH"), (403, "FORBIDDEN"), (429, "RATE_LIMIT"), (500, "UPSTREAM")]:
        with pytest.raises(InventoryError, match=reason):
            client(Mock(return_value={"error": code})).read()
    if client is WMSClient:
        assert not hasattr(client(call), "write")
    else:
        send = Mock(return_value={"confirmed_quantity": 4})
        assert client(send).write(dto, 4, "key") == 4
        assert send.call_args.args[1]["if_match"] == "r1"
        assert send.call_args.args[1]["idempotency_key"] == "key"

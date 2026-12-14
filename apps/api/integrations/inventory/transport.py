from typing import Callable

from pydantic import ValidationError

from .base import InventoryError, WarehouseStock


def request(call: Callable, tool: str, payload: dict, retries: int):
    for attempt in range(retries + 1):
        try:
            reply = call(tool, payload)
        except TimeoutError:
            if attempt == retries:
                raise InventoryError("TIMEOUT") from None
            continue
        except OSError:
            raise InventoryError("UNAVAILABLE") from None
        if not isinstance(reply, dict):
            raise InventoryError("INVALID_RESPONSE")
        if "error" in reply:
            code = str(reply["error"])
            raise InventoryError(
                {
                    "401": "AUTH",
                    "403": "FORBIDDEN",
                    "429": "RATE_LIMIT",
                    "409": "CHANGED",
                    "404": "INVALID_LINK",
                }.get(code, "UPSTREAM")
            )
        return reply


def read_rows(call, tool, model, fields):
    reply = request(call, tool, {}, retries=2)
    try:
        if not isinstance(reply["rows"], list):
            raise TypeError
        return [model(**{name: row[field] for name, field in fields.items()}) for row in reply["rows"]]
    except (ValidationError, KeyError, TypeError):
        raise InventoryError("INVALID_RESPONSE") from None


class WMSClient:
    def __init__(self, call):
        self.call = call

    def read(self) -> list[WarehouseStock]:
        return read_rows(
            self.call,
            "warehouse.list",
            WarehouseStock,
            {
                "depot": "warehouse_code",
                "wms_sku": "product_code",
                "available": "free_units",
                "transit": "inbound_units",
            },
        )

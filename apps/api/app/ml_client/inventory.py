from integrations.inventory.base import InventoryError, PlatformStock
from integrations.inventory.transport import read_rows, request


class PlatformClient:
    def __init__(self, call):
        self.call = call

    def read(self) -> list[PlatformStock]:
        return read_rows(
            self.call,
            "platform.list",
            PlatformStock,
            {
                "depot": "location_id",
                "item": "item_id",
                "variant": "variation_id",
                "quantity": "available_quantity",
                "capacity": "max_quantity",
                "sales_7d": "sold_last_week",
                "active": "is_active",
                "manual": "edited_by_user",
                "revision": "version_id",
            },
        )

    def write(self, listing: PlatformStock, target: int, key: str) -> int:
        reply = request(
            self.call,
            "platform.set",
            {
                "location_id": listing.depot,
                "item_id": listing.item,
                "variation_id": listing.variant,
                "available_quantity": target,
                "if_match": listing.revision,
                "idempotency_key": key,
            },
            retries=0,
        )
        value = reply.get("confirmed_quantity")
        if type(value) is not int or value < 0:
            raise InventoryError("INVALID_RESPONSE")
        return value

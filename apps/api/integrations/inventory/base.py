from typing import Annotated, Protocol

from pydantic import BaseModel, ConfigDict, Field

Count = Annotated[int, Field(ge=0, le=2147483647)]
Code = Annotated[str, Field(min_length=1, pattern=r"\S")]


class StockDTO(BaseModel):
    model_config = ConfigDict(strict=True, frozen=True)
    depot: Code


class PlatformStock(StockDTO):
    item: Code
    variant: str  # Explicit empty string denotes a non-variant listing.
    quantity: Count
    capacity: Count
    sales_7d: Count
    active: bool
    manual: bool
    revision: Code


class WarehouseStock(StockDTO):
    wms_sku: Code
    available: Count
    transit: Count


class PlatformMCP(Protocol):
    def read(self) -> list[PlatformStock]: ...
    def write(self, listing: PlatformStock, target: int, key: str) -> int: ...


class WarehouseMCP(Protocol):
    def read(self) -> list[WarehouseStock]: ...


class InventoryError(Exception):
    pass

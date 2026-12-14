from dataclasses import dataclass, field

from .base import InventoryError, PlatformStock, WarehouseStock


@dataclass
class FakeWarehouseMCP:
    rows: list[WarehouseStock]

    def read(self):
        return self.rows.copy()


@dataclass
class FakeInventoryMCP:
    rows: list[PlatformStock]
    failures: list[str] = field(default_factory=list)
    calls: list[str] = field(default_factory=list)
    applied: dict[str, int] = field(default_factory=dict)

    def read(self):
        return self.rows.copy()

    def write(self, listing, target, key):
        self.calls.append(key)
        if key in self.applied:
            return self.applied[key]
        if self.failures:
            raise InventoryError(self.failures.pop(0))
        if listing not in self.rows:
            raise InventoryError("CHANGED")
        self.rows[self.rows.index(listing)] = listing.model_copy(
            update={
                "quantity": target,
                "manual": False,
                "revision": listing.revision + "+",
            }
        )
        self.applied[key] = target
        return target

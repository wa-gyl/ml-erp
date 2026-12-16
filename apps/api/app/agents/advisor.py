from typing import Protocol, Sequence

from app.services.insights import Finding


class Advisor(Protocol):
    def advise(self, facts: Sequence[Finding]) -> dict[str, str]: ...


class OfflineAdvisor:
    def advise(self, facts: Sequence[Finding]) -> dict[str, str]:
        return {"status": "未接入"}

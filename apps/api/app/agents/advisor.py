from typing import Literal, Protocol, Sequence, TypedDict

from pydantic import Field

from app.auth import Input
from app.services.insights import Finding


class Offline(TypedDict):
    status: Literal["未接入"]


class Advice(Input):
    status: Literal["已接入"]
    suggestion: str = Field(min_length=1)
    evidenceIds: list[str] = Field(min_length=1)


class Advisor(Protocol):
    """Explain ambiguous evidence only. No actions or rule overrides."""
    def advise(self, facts: Sequence[Finding]) -> Offline | Advice: ...


class OfflineAdvisor:
    def advise(self, facts: Sequence[Finding]) -> Offline:
        return {"status": "未接入"}

"""
Portfolio Manager enforcing strict isolation between PERSONAL_PROP and SAAS_TENANT accounts.
"""
from __future__ import annotations
from dataclasses import dataclass, field


@dataclass
class PortfolioSleeve:
    workspace_id: str
    workspace_mode: str  # PERSONAL_PROP | SAAS_TENANT
    capital_inr: float = 300_000.0
    realized_pnl: float = 0.0
    open_positions: list[dict] = field(default_factory=list)


class PortfolioManager:
    def __init__(self) -> None:
        self._books: dict[str, PortfolioSleeve] = {}

    def get_or_create_book(self, workspace_id: str, mode: str = "PERSONAL_PROP", capital: float = 300_000.0) -> PortfolioSleeve:
        if workspace_id not in self._books:
            self._books[workspace_id] = PortfolioSleeve(workspace_id=workspace_id, workspace_mode=mode, capital_inr=capital)
        return self._books[workspace_id]

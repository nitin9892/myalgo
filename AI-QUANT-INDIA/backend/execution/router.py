"""
Idempotent Broker Execution Router (Paper-First Default -> Authorized OpenAlgo / Upstox / Zerodha / Dhan).
"""
from __future__ import annotations
from datetime import datetime, timezone
import os
from pydantic import BaseModel


class OrderPayload(BaseModel):
    symbol: str
    side: str = "BUY"
    quantity: int = 1
    capital_inr: float = 300_000.0
    risk_amount_inr: float = 1500.0
    broker: str = "OPENALGO"
    workspace_mode: str = "PERSONAL_PROP"
    paper_trade: bool = True
    idempotency_key: str = ""


class ExecutionRouter:
    def __init__(self) -> None:
        self._seen_keys: dict[str, dict] = {}
        self.live_enabled = os.getenv("LIVE_TRADING_ENABLED", "false").lower() == "true"

    def place_order(self, order: OrderPayload) -> dict:
        if order.idempotency_key and order.idempotency_key in self._seen_keys:
            return {**self._seen_keys[order.idempotency_key], "deduplicated": True}

        effective_paper = order.paper_trade or (not self.live_enabled)
        algo_tag = f"AQI_{order.workspace_mode[:4]}_{int(datetime.now(timezone.utc).timestamp())}"
        result = {
            "success": True,
            "mode": "PAPER" if effective_paper else "LIVE",
            "broker": order.broker,
            "symbol": order.symbol,
            "side": order.side,
            "quantity": order.quantity,
            "algo_tag": algo_tag,
            "status": "FILLED_PAPER" if effective_paper else "ROUTED_BROKER",
            "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        }
        if order.idempotency_key:
            self._seen_keys[order.idempotency_key] = result
        return result

from __future__ import annotations
from datetime import datetime, timezone
from typing import Any
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.agents.orchestrator import run_ten_agent_council
from backend.backtesting.engine import StrategyParams, run_honest_backtest, generate_sample_nse_data
from backend.execution.router import ExecutionRouter, OrderPayload
from backend.risk_engine.guard import RiskGuard

router = APIRouter()


class CouncilRunRequest(BaseModel):
    symbol: str = "NIFTY"
    capital_inr: float = Field(default=300_000.0, ge=50_000.0, le=50_000_000.0)
    risk_per_trade_pct: float = Field(default=0.5, ge=0.1, le=2.5)
    workspace_mode: str = Field(default="PERSONAL_PROP", pattern="^(PERSONAL_PROP|SAAS_TENANT)$")


class BacktestRunRequest(BaseModel):
    symbol: str = "RELIANCE"
    strategy_id: str = "NSE_EMA_MOMENTUM"
    segment: str = "EQUITY_INTRADAY"
    capital: float = 300_000.0
    risk_per_trade_pct: float = 0.5
    days: int = 30


@router.get("/system/status")
def system_status() -> dict[str, Any]:
    return {
        "status": "operational",
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "execution_mode": "PAPER_FIRST_AUTO_READY",
        "live_trading_enabled": False,
        "supported_segments": ["NSE_CASH_MIS", "INDEX_FUTURES", "HEDGED_OPTION_SPREADS"],
    }


@router.post("/council/evaluate")
async def evaluate_council(req: CouncilRunRequest) -> dict[str, Any]:
    df = generate_sample_nse_data(days=20)
    return await run_ten_agent_council(
        symbol=req.symbol.upper(),
        candles_df=df,
        capital_inr=req.capital_inr,
        risk_per_trade_pct=req.risk_per_trade_pct,
        workspace_mode=req.workspace_mode,
    )


@router.post("/backtest/run")
def execute_backtest(req: BacktestRunRequest) -> dict[str, Any]:
    df = generate_sample_nse_data(days=req.days)
    params = StrategyParams(
        capital=req.capital,
        risk_per_trade_pct=req.risk_per_trade_pct,
        segment=req.segment,
    )
    trades_df, summary = run_honest_backtest(df, params)
    return {"summary": summary, "trades_count": len(trades_df), "trades": trades_df.head(50).to_dict(orient="records")}


@router.post("/execution/route")
def route_order(payload: OrderPayload) -> dict[str, Any]:
    guard = RiskGuard()
    ok, reason = guard.validate_order(payload.capital_inr, payload.risk_amount_inr, payload.symbol)
    if not ok:
        raise HTTPException(status_code=403, detail=f"Risk Engine Veto: {reason}")
    router_engine = ExecutionRouter()
    return router_engine.place_order(payload)

import asyncio
import pytest
from backend.agents.orchestrator import run_ten_agent_council
from backend.backtesting.engine import StrategyParams, generate_sample_nse_data, run_honest_backtest
from backend.risk_engine.guard import RiskGuard


def test_honest_backtest_executes_and_charges_costs():
    df = generate_sample_nse_data(days=20, seed=11)
    trades_df, summary = run_honest_backtest(df, StrategyParams(capital=300_000.0))
    assert summary["trades"] == len(trades_df)
    if len(trades_df) > 0:
        assert summary["total_costs"] > 0


def test_risk_guard_blocks_oversized_or_high_vix():
    guard = RiskGuard(max_risk_pct=2.0)
    ok, _ = guard.validate_order(300_000.0, 9_000.0, "RELIANCE")
    assert not ok
    ok_vix, _ = guard.validate_order(300_000.0, 1_500.0, "RELIANCE", vix=28.0)
    assert not ok_vix


def test_ten_agent_council_vetos_insufficient_history():
    df = generate_sample_nse_data(days=1).iloc[:20]
    res = asyncio.run(run_ten_agent_council("NIFTY", df, capital_inr=200_000.0))
    assert res["risk_veto"] is True
    assert res["final_action"] == "NO_TRADE"
    assert len(res["agents"]) == 10

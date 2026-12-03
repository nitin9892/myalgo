from __future__ import annotations
import pandas as pd
from backend.agents.contracts import AgentAssessment, BaseResearchAgent
from backend.backtesting.engine import StrategyParams, run_honest_backtest


class QuantResearchAgent(BaseResearchAgent):
    agent_number = 6
    agent_name = "Quantitative Research & Strategy"

    async def analyse(self, symbol: str, df: pd.DataFrame, context: dict) -> AgentAssessment:
        params = StrategyParams(
            capital=float(context.get("capital_inr", 300_000.0)),
            risk_per_trade_pct=float(context.get("risk_per_trade_pct", 0.5)),
        )
        _, summary = run_honest_backtest(df, params)
        pf = float(summary.get("profit_factor", 0.0))
        trades = int(summary.get("trades", 0))
        rejected = trades >= 4 and pf < 1.0
        context["backtest_summary"] = summary
        context["strategy_rejected"] = rejected

        return AgentAssessment(
            agent_number=self.agent_number,
            agent_name=self.agent_name,
            instrument_key=symbol,
            stance="neutral" if rejected else ("bullish" if pf >= 1.1 else "neutral"),
            confidence=0.3 if rejected else min(0.85, 0.45 + pf * 0.15),
            reliability_weight=0.3 if rejected else 1.2,
            score_contribution=0 if rejected else (40 if pf >= 1.1 else 0),
            evidence=[f"Honest Backtest PF={pf}, WinRate={summary.get('win_rate_pct', 0)}%, Statutory Costs=₹{summary.get('total_costs', 0)}"],
            risks=["Rejected: PF < 1.0 after Indian STT/brokerage" if rejected else "Monitor out-of-sample walk-forward drift"],
        )

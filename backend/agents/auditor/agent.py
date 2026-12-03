from __future__ import annotations
import pandas as pd
from backend.agents.contracts import AgentAssessment, BaseResearchAgent


class PerformanceAuditorAgent(BaseResearchAgent):
    agent_number = 9
    agent_name = "Backtesting & Performance Auditor"

    async def analyse(self, symbol: str, df: pd.DataFrame, context: dict) -> AgentAssessment:
        rejected = bool(context.get("strategy_rejected", False))
        summary = context.get("backtest_summary", {})
        return AgentAssessment(
            agent_number=self.agent_number,
            agent_name=self.agent_name,
            instrument_key=symbol,
            stance="bearish" if rejected else "neutral",
            confidence=0.78,
            reliability_weight=1.15,
            score_contribution=-30 if rejected else 15,
            evidence=[f"Audited {summary.get('trades', 0)} historical trades; overfit/edge status={'REJECTED' if rejected else 'PASSED'}"],
            risks=["Strategy edge unstable after statutory costs" if rejected else "Enforce realistic 2 bps slippage budget"],
        )

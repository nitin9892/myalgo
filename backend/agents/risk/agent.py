from __future__ import annotations
import pandas as pd
from backend.agents.contracts import AgentAssessment, BaseResearchAgent
from backend.risk_engine.guard import RiskGuard


class RiskManagementAgent(BaseResearchAgent):
    agent_number = 8
    agent_name = "Risk Management Agent"

    async def analyse(self, symbol: str, df: pd.DataFrame, context: dict) -> AgentAssessment:
        capital = float(context.get("capital_inr", 300_000.0))
        risk_pct = float(context.get("risk_per_trade_pct", 0.5))
        risk_inr = capital * (risk_pct / 100.0)
        vix = float(context.get("india_vix", 14.5))

        guard = RiskGuard()
        ok, msg = guard.validate_order(capital, risk_inr, symbol, vix=vix)
        if len(df) < 50:
            ok = False
            msg = f"Insufficient candles ({len(df)}/50 minimum)."

        context["risk_veto"] = not ok
        context["risk_reason"] = msg
        return AgentAssessment(
            agent_number=self.agent_number,
            agent_name=self.agent_name,
            instrument_key=symbol,
            stance="neutral",
            confidence=0.95,
            reliability_weight=1.5,
            score_contribution=0,
            veto_triggered=not ok,
            evidence=[msg],
            risks=["Independent deterministic risk veto cannot be bypassed by CIO or LLMs"],
        )

from __future__ import annotations
import pandas as pd
from backend.agents.contracts import AgentAssessment, BaseResearchAgent


class CioSynthesizerAgent(BaseResearchAgent):
    agent_number = 10
    agent_name = "Chief Investment Officer (CIO)"

    async def analyse(self, symbol: str, df: pd.DataFrame, context: dict) -> AgentAssessment:
        assessments: list[AgentAssessment] = context.get("assessments", [])
        risk_veto = bool(context.get("risk_veto", False))
        weighted_score = sum(int(a.score_contribution * a.reliability_weight) for a in assessments)

        if risk_veto:
            action, stance = "NO_TRADE", "neutral"
        elif weighted_score >= 90:
            action, stance = "BUY", "bullish"
        elif weighted_score <= -90:
            action, stance = "SELL", "bearish"
        else:
            action, stance = "WAIT", "neutral"

        context["final_action"] = action
        context["weighted_score"] = weighted_score
        return AgentAssessment(
            agent_number=self.agent_number,
            agent_name=self.agent_name,
            instrument_key=symbol,
            stance=stance,
            confidence=min(0.9, 0.4 + abs(weighted_score) / 350),
            reliability_weight=1.0,
            score_contribution=max(-100, min(100, weighted_score)),
            evidence=[f"Final Action={action} | Weighted Consensus={weighted_score}"],
            risks=[context.get("risk_reason", "Respect 15:15 IST intraday square-off")],
        )

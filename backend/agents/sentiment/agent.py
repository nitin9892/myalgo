from __future__ import annotations
import pandas as pd
from backend.agents.contracts import AgentAssessment, BaseResearchAgent


class SentimentAgent(BaseResearchAgent):
    agent_number = 7
    agent_name = "Market Sentiment & Behavioural"

    async def analyse(self, symbol: str, df: pd.DataFrame, context: dict) -> AgentAssessment:
        vix = float(context.get("india_vix", 14.5))
        breadth = float(context.get("breadth_pct", 52.0))
        stance = "bullish" if breadth >= 60 else "bearish" if breadth <= 40 else "neutral"
        return AgentAssessment(
            agent_number=self.agent_number,
            agent_name=self.agent_name,
            instrument_key=symbol,
            stance=stance,
            confidence=0.58,
            reliability_weight=0.9,
            score_contribution=int((breadth - 50) * 1.1),
            evidence=[f"NSE Breadth={breadth:.0f}%, India VIX={vix:.2f}"],
            risks=["Extreme low VIX (<12) leaves complacent positioning vulnerable to sudden shocks"],
        )

from __future__ import annotations
import pandas as pd
from backend.agents.contracts import AgentAssessment, BaseResearchAgent


class OrderFlowAgent(BaseResearchAgent):
    agent_number = 5
    agent_name = "Volume & Order Flow Analyst"

    async def analyse(self, symbol: str, df: pd.DataFrame, context: dict) -> AgentAssessment:
        vols = df["volume"].astype(float)
        avg20 = float(vols.iloc[-21:-1].mean()) if len(vols) >= 21 else float(vols.mean())
        rvol = float(vols.iloc[-1]) / avg20 if avg20 > 0 else 1.0
        last = df.iloc[-1]
        span = max(0.01, float(last["high"] - last["low"]))
        close_pos = float(last["close"] - last["low"]) / span
        stance = "bullish" if rvol >= 1.15 and close_pos >= 0.65 else "bearish" if rvol >= 1.15 and close_pos <= 0.35 else "neutral"
        context["rvol"] = rvol
        return AgentAssessment(
            agent_number=self.agent_number,
            agent_name=self.agent_name,
            instrument_key=symbol,
            stance=stance,
            confidence=0.62,
            reliability_weight=1.05,
            score_contribution=45 if stance == "bullish" else -45 if stance == "bearish" else 0,
            evidence=[f"RVOL={rvol:.2f}x | Bar Close Ratio={close_pos*100:.0f}%"],
            risks=["Reject breakouts where RVOL < 0.75x"],
        )

from __future__ import annotations
import pandas as pd
from backend.agents.contracts import AgentAssessment, BaseResearchAgent
from backend.strategies.nse_strategies import atr, ema, rsi


class TechnicalAnalysisAgent(BaseResearchAgent):
    agent_number = 2
    agent_name = "Technical Analysis Specialist"

    async def analyse(self, symbol: str, df: pd.DataFrame, context: dict) -> AgentAssessment:
        closes = df["close"]
        spot = float(closes.iloc[-1])
        e20 = float(ema(closes, 20).iloc[-1])
        e50 = float(ema(closes, 50).iloc[-1])
        last_rsi = float(rsi(closes, 14).iloc[-1])
        last_atr = float(atr(df, 14).iloc[-1])

        votes = (1 if spot > e20 else -1) + (1 if e20 > e50 else -1) + (1 if last_rsi >= 55 else -1 if last_rsi <= 45 else 0)
        stance = "bullish" if votes >= 2 else "bearish" if votes <= -2 else "neutral"
        score = int(votes * 25)
        context["spot"] = spot
        context["atr"] = last_atr
        return AgentAssessment(
            agent_number=self.agent_number,
            agent_name=self.agent_name,
            instrument_key=symbol,
            stance=stance,
            confidence=0.68,
            reliability_weight=1.15,
            score_contribution=score,
            evidence=[f"Spot={spot:.2f}, RSI={last_rsi:.1f}, ATR={last_atr:.2f}, EMA20={e20:.2f}"],
            risks=["Never chase signals if RSI > 70 or RSI < 30 without regime confluence"],
        )

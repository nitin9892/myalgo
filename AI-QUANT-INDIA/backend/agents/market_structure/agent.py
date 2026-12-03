from __future__ import annotations
import pandas as pd
from backend.agents.contracts import AgentAssessment, BaseResearchAgent
from backend.strategies.nse_strategies import adx, ema


class MarketStructureAgent(BaseResearchAgent):
    agent_number = 1
    agent_name = "Market Structure Analyst"

    async def analyse(self, symbol: str, df: pd.DataFrame, context: dict) -> AgentAssessment:
        closes = df["close"]
        e20 = float(ema(closes, 20).iloc[-1])
        e50 = float(ema(closes, 50).iloc[-1])
        last_adx = float(adx(df, 14).iloc[-1])
        spot = float(closes.iloc[-1])

        if last_adx >= 22 and e20 > e50 and spot > e50:
            regime, stance, score = "TRENDING_BULL", "bullish", 70
        elif last_adx >= 22 and e20 < e50 and spot < e50:
            regime, stance, score = "TRENDING_BEAR", "bearish", -70
        else:
            regime, stance, score = "RANGEBOUND", "neutral", 0

        context["regime"] = regime
        return AgentAssessment(
            agent_number=self.agent_number,
            agent_name=self.agent_name,
            instrument_key=symbol,
            stance=stance,
            confidence=min(0.95, 0.55 + abs(last_adx - 20) / 35),
            reliability_weight=1.25,
            score_contribution=score,
            evidence=[f"Regime={regime} | ADX={last_adx:.1f} | EMA20={e20:.2f} vs EMA50={e50:.2f}"],
            risks=["Compression near Pivot/VWAP may trigger sideways chop"],
        )

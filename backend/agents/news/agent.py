from __future__ import annotations
import pandas as pd
from backend.agents.contracts import AgentAssessment, BaseResearchAgent


class NewsIntelligenceAgent(BaseResearchAgent):
    agent_number = 3
    agent_name = "News & Global Intelligence"

    async def analyse(self, symbol: str, df: pd.DataFrame, context: dict) -> AgentAssessment:
        headlines = context.get("news_items", [])
        if not headlines:
            return AgentAssessment(
                agent_number=self.agent_number,
                agent_name=self.agent_name,
                instrument_key=symbol,
                stance="insufficient_data",
                confidence=0.2,
                reliability_weight=0.15,
                score_contribution=0,
                evidence=["No live authorised news feed passed; refusing to invent breaking news."],
                risks=["Check RBI MPC, SEBI circulars, Fed FOMC calendar before live deploy"],
            )
        avg_score = sum(h.get("score", 0.0) for h in headlines) / len(headlines)
        stance = "bullish" if avg_score >= 0.15 else "bearish" if avg_score <= -0.15 else "neutral"
        return AgentAssessment(
            agent_number=self.agent_number,
            agent_name=self.agent_name,
            instrument_key=symbol,
            stance=stance,
            confidence=0.65,
            reliability_weight=1.0,
            score_contribution=int(avg_score * 60),
            evidence=[f"Evaluated {len(headlines)} verified headlines (avg_score={avg_score:.2f})"],
            risks=["Filter out news older than 36h as non-breaking"],
        )

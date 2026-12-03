from __future__ import annotations
import pandas as pd
from backend.agents.contracts import AgentAssessment, BaseResearchAgent


class OptionsChainAgent(BaseResearchAgent):
    agent_number = 4
    agent_name = "Options Chain Specialist"

    async def analyse(self, symbol: str, df: pd.DataFrame, context: dict) -> AgentAssessment:
        chain = context.get("option_chain")
        if not chain or not chain.get("available"):
            return AgentAssessment(
                agent_number=self.agent_number,
                agent_name=self.agent_name,
                instrument_key=symbol,
                stance="insufficient_data",
                confidence=0.15,
                reliability_weight=0.15,
                score_contribution=0,
                evidence=["Live NSE Option Chain feed not attached; synthetic OI fabrication disabled."],
                risks=["Connect Upstox / Dhan option chain token for live OI, Greeks, and Max Pain"],
            )
        pcr = float(chain.get("pcr", 1.0))
        stance = "bullish" if pcr >= 1.15 else "bearish" if pcr <= 0.85 else "neutral"
        return AgentAssessment(
            agent_number=self.agent_number,
            agent_name=self.agent_name,
            instrument_key=symbol,
            stance=stance,
            confidence=0.78,
            reliability_weight=1.25,
            score_contribution=55 if stance == "bullish" else -55 if stance == "bearish" else 0,
            evidence=[f"Live PCR={pcr}, MaxPain={chain.get('max_pain')}"],
            risks=["Never treat OI concentration alone as guaranteed support/resistance"],
        )

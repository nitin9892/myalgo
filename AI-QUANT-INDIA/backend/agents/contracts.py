from __future__ import annotations
from datetime import datetime, timezone
from typing import Literal
import pandas as pd
from pydantic import BaseModel, Field


class AgentMessage(BaseModel):
    from_agent: str
    to_agent: str
    message_type: Literal["CHALLENGE", "CONFIRMATION", "DATA_FLAG", "VETO_LOCK"]
    message: str


class AgentAssessment(BaseModel):
    agent_number: int
    agent_name: str
    instrument_key: str
    stance: Literal["bullish", "bearish", "neutral", "insufficient_data"]
    confidence: float = Field(ge=0.0, le=1.0)
    reliability_weight: float = 1.0
    score_contribution: int = Field(ge=-100, le=100)
    evidence: list[str] = Field(default_factory=list)
    risks: list[str] = Field(default_factory=list)
    veto_triggered: bool = False
    as_of_utc: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class BaseResearchAgent:
    agent_number: int = 0
    agent_name: str = "base-agent"

    async def analyse(self, symbol: str, df: pd.DataFrame, context: dict) -> AgentAssessment:
        raise NotImplementedError

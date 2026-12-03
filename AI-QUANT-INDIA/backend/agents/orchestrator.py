from __future__ import annotations
import asyncio
import pandas as pd
from backend.agents.contracts import AgentMessage
from backend.agents.market_structure.agent import MarketStructureAgent
from backend.agents.technical.agent import TechnicalAnalysisAgent
from backend.agents.news.agent import NewsIntelligenceAgent
from backend.agents.options.agent import OptionsChainAgent
from backend.agents.order_flow.agent import OrderFlowAgent
from backend.agents.quant.agent import QuantResearchAgent
from backend.agents.sentiment.agent import SentimentAgent
from backend.agents.risk.agent import RiskManagementAgent
from backend.agents.auditor.agent import PerformanceAuditorAgent
from backend.agents.cio.agent import CioSynthesizerAgent


async def run_ten_agent_council(
    symbol: str,
    candles_df: pd.DataFrame,
    capital_inr: float = 300_000.0,
    risk_per_trade_pct: float = 0.5,
    workspace_mode: str = "PERSONAL_PROP",
) -> dict:
    context: dict = {
        "capital_inr": capital_inr,
        "risk_per_trade_pct": risk_per_trade_pct,
        "workspace_mode": workspace_mode,
        "india_vix": 14.5,
        "breadth_pct": 54.0,
    }
    messages: list[AgentMessage] = []

    specialists = [
        MarketStructureAgent(),
        TechnicalAnalysisAgent(),
        NewsIntelligenceAgent(),
        OptionsChainAgent(),
        OrderFlowAgent(),
        QuantResearchAgent(),
        SentimentAgent(),
    ]
    results = await asyncio.gather(*(a.analyse(symbol, candles_df, context) for a in specialists))

    if context.get("rvol", 1.0) < 0.75:
        messages.append(
            AgentMessage(
                from_agent="Order Flow Analyst",
                to_agent="Technical Specialist",
                message_type="CHALLENGE",
                message="Challenging breakout signal due to weak relative volume (<0.75x).",
            )
        )

    risk_res = await RiskManagementAgent().analyse(symbol, candles_df, context)
    auditor_res = await PerformanceAuditorAgent().analyse(symbol, candles_df, context)

    early = [*results, risk_res, auditor_res]
    context["assessments"] = early
    cio_res = await CioSynthesizerAgent().analyse(symbol, candles_df, context)

    return {
        "symbol": symbol,
        "workspace_mode": workspace_mode,
        "final_action": context.get("final_action", "WAIT"),
        "weighted_score": context.get("weighted_score", 0),
        "risk_veto": context.get("risk_veto", False),
        "agent_messages": [m.model_dump() for m in messages],
        "agents": [a.model_dump() for a in [*early, cio_res]],
    }

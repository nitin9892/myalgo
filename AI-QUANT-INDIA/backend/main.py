from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from backend.api.routes import router

app = FastAPI(
    title="AI Quant India Institutional API",
    version="1.0.0",
    description="10-Agent Collaborative NSE/BSE Equity + F&O Trading Architecture (Personal Prop + Commercial SaaS)",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router, prefix="/api/v1")


@app.get("/health", tags=["system"])
def health() -> dict[str, str | bool]:
    return {
        "status": "ok",
        "service": "ai-quant-india",
        "market_scope": "NSE_BSE_EQUITY_AND_FO",
        "capital_band_inr": "100000-500000",
        "live_trading_enabled": False,
    }

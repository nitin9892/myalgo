# AI-QUANT-INDIA — Institutional Multi-Agent Algorithmic Trading Platform

Designed for **Indian Financial Markets (NSE & BSE)** supporting **Equity Cash + F&O (Futures & Hedged Options Spreads)**, dual **Personal Prop + Commercial SaaS** workspaces, calibrated for **₹1–5 Lakh** initial capital with a safe path to **Fully Automated Execution**.

*(Note: A live serverless/Full-Stack Next.js deployment of this platform is also immediately runnable directly from the root `Myalgo` workspace at `/quant-india`, `/brokers`, `/admin`, and `/rbac-demo`.)*

## Repository Layout
```
AI-QUANT-INDIA/
├── backend/
│   ├── api/
│   ├── market_data/
│   ├── agents/
│   │   ├── market_structure/
│   │   ├── technical/
│   │   ├── news/
│   │   ├── options/
│   │   ├── order_flow/
│   │   ├── quant/
│   │   ├── sentiment/
│   │   ├── risk/
│   │   ├── auditor/
│   │   └── cio/
│   ├── strategies/
│   ├── backtesting/
│   ├── execution/
│   ├── portfolio/
│   └── risk_engine/
├── frontend/
│   ├── dashboard/
│   ├── agent_centre/
│   ├── options/
│   ├── portfolio/
│   ├── research/
│   └── admin/
├── infrastructure/
│   ├── docker/
│   ├── database/
│   └── monitoring/
├── tests/
├── documentation/
└── README.md
```

## Quick Start (Python 3.12+ & Docker)
```powershell
docker compose -f infrastructure/docker/docker-compose.yml up -d
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e .[dev]
uvicorn backend.main:app --reload --port 8000
```
Run tests from `AI-QUANT-INDIA`: `pytest`.

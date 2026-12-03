# AI-QUANT-INDIA Architecture & SEBI Governance Reference

- **Dual Market Scope:** NSE Cash Equities + F&O (Index Futures & Defined-Risk Option Spreads).
- **Capital Band:** ₹1,00,000 – ₹5,00,000 (prioritizing Equity MIS and hedged spreads at ₹1–2.5L).
- **Dual Business Track:** Isolated `PERSONAL_PROP` execution books and `SAAS_TENANT` customer workspaces.
- **Safety Interlocks:**
  - `LIVE_TRADING_ENABLED=false` default.
  - Non-overridable deterministic `RiskGuard` in `backend/risk_engine/guard.py` and `Agent #8`.
  - Unique Exchange `algoTag` + idempotent order routing + `15:15 IST` auto square-off.
  - Complete static IP & SEBI retail algo registration required prior to enabling live automated client orders.

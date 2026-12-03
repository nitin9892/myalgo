# AI Quant India — Finalized Institutional Architecture & Development Roadmap

## 1. Locked Strategic Requirements
| Dimension | Locked Decision | Engineering & Quant Implications |
| :--- | :--- | :--- |
| **Market Coverage** | **Both: NSE Equity + F&O** | Supports NSE Cash Equity MIS, Index/Stock Futures, and Defined-Risk Index Option Spreads (`NIFTY`, `BANKNIFTY`, `FINNIFTY`, `MIDCPNIFTY`, `SENSEX`, Liquid Bluechips). |
| **Business Model** | **Both: Personal Prop Trading + Commercial SaaS** | Strict workspace separation (`PERSONAL_PROP` vs `SAAS_TENANT`), isolated per-tenant API vault, Supabase `[UID:...]` trade scoping, and 4 commercial plans (`BASIC`, `PRO`, `PREMIUM`, `INSTITUTIONAL`). |
| **Initial Capital** | **₹1,00,000 – ₹5,00,000 (₹1–5 Lakh)** | Capital-aware feasibility gate inside Risk Guardian & CIO: prioritizes **NSE Cash MIS** & **Hedged Option Spreads** (Bull Put / Bear Call / Iron Condor requiring ~₹25k–₹55k margin/lot) over naked unhedged futures at ₹1–2.5L, capping max risk/trade at `0.5%–1.0%` (`₹500–₹5,000`) and max daily drawdown at `-1.5%`. |
| **Execution Mode** | **Fully Automated Execution** | Asynchronous state-machine (`PAPER` -> `MANUAL_APPROVAL` -> `SEMI_AUTO` -> `AUTO_EXECUTION`), idempotency deduplication, automated `15:15 IST` square-off, Exchange Algo Tagging (`algoTag`), and fail-closed `LIVE_TRADING_ENABLED` safety interlock. |

---

## 2. Capital Allocation & Strategy Blueprint (₹1–5 Lakh Realities)
Because naked NSE index futures and naked option selling carry heavy SPAN + Exposure margin (`~₹1.4L–₹2.2L` per lot) and uncapped gap risk, the engine enforces automatic tier sizing:
1. **Tier A (`₹1.0L – ₹2.5L`):**
   - **Equity MIS (`50%` allocation):** `NSE_EMA_MOMENTUM`, `NSE_ORB_VWAP_ALPHA`, `NSE_FVG_INSTITUTIONAL` across liquid stocks (`RELIANCE`, `HDFCBANK`, `ICICIBANK`, `INFY`, `TCS`, `SBIN`).
   - **F&O Hedged Spreads (`50%` allocation):** Credit/Debit Spreads (`BULL_PUT_SPREAD`, `BEAR_CALL_SPREAD`) capped at 1–2 hedged lots; naked futures flagged by Risk Guardian if risk distance exceeds cap.
2. **Tier B (`₹2.5L – ₹5.0L`):**
   - Diversified multi-strategy sleeve combining Equity Intraday + Defined-Risk Index Iron Condors / Directional Spreads + selective hedged Futures with strict portfolio heat cap (`<= 2.5%` simultaneous open risk).

---

## 3. Target System Topology (Dual Workspace + Full-Auto Pipeline)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ 1. AUTHORISED INGESTION & DATA INTEGRITY LAYER                              │
│    • Prices/OHLCV: Upstox v2 / OpenAlgo / DhanHQ / Yahoo NSE+BSE (1m..1wk)  │
│    • Option Chain: Upstox / DhanHQ / NSE Live (Zero Synthetic Fabrication)  │
│    • News & Macro: ET / LiveMint / Moneycontrol / RBI RSS (>36h Stale Guard)│
└──────────────────────────────────┬──────────────────────────────────────────┘
                                   ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ 2. DETERMINISTIC QUANT & STATUTORY VALIDATION ENGINE                        │
│    • Indicators: EMA(9/20/50/200), RSI, MACD, ATR Supertrend, BB, Fib, POC │
│    • Tax Engine: Brokerage, STT, NSE Txn, GST 18%, SEBI Fees, Stamp Duty    │
│    • Validation: 70/30 Walk-Forward OOS + 250x Monte Carlo + Overfit Reject │
└──────────────────────────────────┬──────────────────────────────────────────┘
                                   ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ 3. 10-AGENT COLLABORATIVE COUNCIL (src/lib/india/agentsCouncil.ts)          │
│    • Specialists #1–#7 ──► Inter-Agent Challenge / Data-Flag Message Bus    │
│    • Gatekeepers #8 Risk Guardian (Independent VETO) & #9 Perf Auditor      │
│    • Lead #10 CIO Synthesizer ──► Reliability-Weighted Consensus Verdict     │
└──────────────────────────────────┬──────────────────────────────────────────┘
                                   ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ 4. FULLY AUTOMATED EXECUTION ENGINE (src/app/api/india/auto-cycle & execute)│
│    • Dual Isolation: workspaceMode = 'PERSONAL_PROP' | 'SAAS_TENANT'        │
│    • State Machine: SIGNAL -> RISK_PASS -> IDEMPOTENT_ROUTE -> RECONCILE    │
│    • Safety Lock: LIVE_TRADING_ENABLED=false until Static IP + SEBI Audit   │
│    • Auto Square-Off: Mandatory intraday flatten at 15:15 IST               │
│    • Adapters: Zerodha Kite v3, Upstox v2, DhanHQ v2, Angel One, OpenAlgo   │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Database Architecture (`supabase/india_quant_schema.sql`)
- `access_tokens`: License token registry with `plan_tier` (`BASIC` | `PRO` | `PREMIUM` | `INSTITUTIONAL`), `allowed_brokers`, `allowed_strategies`, `allowed_timeframes`, `commission_rate`.
- `nse_market_candles`: Validated deduplicated NSE/BSE OHLCV time-series (`symbol`, `exchange`, `timeframe`, `candle_time`).
- `nse_option_chain_snapshots`: Captured Option Chain snapshots, PCR, Max Pain, OI Walls, IV%ile, and `oi_activity_regime`.
- `india_market_news`: Timestamped financial/RBI/SEBI headlines with reliability, age, and ticker tags.
- `ai_council_decisions`: Immutable 10-Agent Council audit logs + inter-agent challenge payloads.
- `execution_idempotency`: Duplicate-order lock keyed by `(user_id, idempotency_key)` storing Exchange `algoTag` and broker order IDs.

---

## 5. Regulatory & Commercial SaaS Guardrails (India / SEBI)
1. **Strict Separation of Business Tracks:**
   - **Personal Prop Track (`PERSONAL_PROP`):** Your own capital (`₹1–5L`) running via your private API keys and `CRON_SECRET` automated loop.
   - **Commercial SaaS Track (`SAAS_TENANT`):** Customer workspaces remain completely tenant-isolated; broker secrets never cross tenants or touch client browsers/LLMs.
2. **Pre-Live Compliance Gates Before Flipping `LIVE_TRADING_ENABLED=true`:**
   - Exchange unique Algo ID tagging (`algoTag`) & Broker Empanelment / White-box registration.
   - Dedicated Static IP egress for order routing endpoints (`/api/india/execute`, `/api/india/auto-cycle`).
   - Independent Indian securities counsel sign-off distinguishing software/automation tools from SEBI IA / RA advisory services.

---

## 6. Finalised 8-Phase Development & Launch Roadmap

| Phase | Milestone | Status in `Myalgo` | Next Action / Exit Criteria |
| :--- | :--- | :--- | :--- |
| **Phase 1** | Core Architecture, Multi-Tenant Auth & DB Schema | **Completed** (`requestAuth`, `india_quant_schema.sql`) | Apply `india_quant_schema.sql` in Supabase Dashboard |
| **Phase 2** | Real NSE/BSE Data, Live RSS News & Option Chain | **Completed** (`nseData.ts`, `newsFeed.ts`, `greeks.ts`) | Connect Upstox / Dhan token in `/brokers` for live OI |
| **Phase 3** | 10-Agent Collaborative Council & Risk Veto | **Completed** (`agentsCouncil.ts`, Inter-Agent Debate Bus) | Optionally set `GEMINI_API_KEY` for CIO LLM summaries |
| **Phase 4** | Equity + F&O Strategies, Statutory Tax & Walk-Forward/MC | **Completed** (`strategies.ts`, ₹1–5L Feasibility Guard) | Calibrate `NSE_EMA_MOMENTUM` & `ORB` params over 30–55d |
| **Phase 5** | Institutional War Room, Options & Compliance UI | **Completed** (`/quant-india`, `/brokers`, `/admin`, `/rbac-demo`) | Review all 5 tabs & RBAC tiers end-to-end |
| **Phase 6** | Paper Burn-In & Automated Cycle Testing (`₹1–5L`) | **Ready Now** (`auto-cycle` + `PAPER` execution loop) | Run 2–4 weeks of live market paper cycles (`15:15` exit test) |
| **Phase 7** | Compliance Sign-Off & Broker Algo Registration | **Pre-Live Gate** (`LIVE_TRADING_ENABLED=false`) | Provision Static IP, complete Zerodha/Upstox/Dhan algo tags |
| **Phase 8** | Commercial SaaS Launch & Billing Webhooks | **Architecture Ready** (`plan_tier` + Commission Ledger) | Wire Razorpay/Cashfree subscription webhooks & launch BASIC/PRO first |

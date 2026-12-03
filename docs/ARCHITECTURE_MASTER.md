# AI Quant India — Institutional Architecture & Delivery Dossier

## 1. System Architecture & Bounded Contexts
Built natively on Next.js 14 App Router + TypeScript + Supabase/PostgreSQL (`C:\Users\nitin\Myalgo`) following strict modular boundaries:

```
Market & Macro Ingestion (Yahoo NSE/BSE, Upstox v2, Dhan v2, NSE Option Chain, ET/Mint/MC/RBI RSS)
   │
   ▼
Data Normalization & Validation (Timestamp sorting, zero-price/duplicate checks, freshness >36h decay)
   │
   ├──► Quantitative Research Engine (EMA 9/20/50/200, RSI, MACD, ATR Supertrend, BB, Fib, Pivots, POC, Black-Scholes Greeks)
   │      └── Honest Backtester (Next-Bar Open, Stop-Wins-Ties, STT/Brokerage/GST/SEBI/Stamp, Walk-Forward 70/30 OOS, 250x Monte Carlo)
   │
   ▼
10-Agent AI Research Council (`src/lib/india/agentsCouncil.ts`)
   ├── Agents #1–#7: Parallel Specialist Assessments + Inter-Agent Challenge / Data-Flag Bus
   ├── Agent #8: Risk Management Agent (Independent Deterministic Veto)
   ├── Agent #9: Backtesting & Performance Auditor (Overfit & Cost Audit)
   └── Agent #10: CIO / Research Synthesizer (Weighted Evidence Score + Final Action + T1/T2 + Holding Period)
   │
   ▼
Idempotent Execution Router (`src/app/api/india/execute/route.ts`)
   ├── Default: PAPER Sandbox (`LIVE_TRADING_ENABLED=false`)
   └── Broker Adapters: Zerodha Kite v3, Upstox v2/v3, Angel One SmartAPI, DhanHQ v2, OpenAlgo Bridge
```

## 2. Complete 10-Agent Collaborative Team
1. **Market Structure Analyst (#1):** Classifies regime (`TRENDING_BULL`, `TRENDING_BEAR`, `RANGEBOUND`, `HIGH_VOLATILITY_EVENT`) using NIFTY, BANKNIFTY, SENSEX, MIDCPNIFTY, ADX, Supertrend, India VIX, Pivots, and Volume Profile POC.
2. **Technical Analysis Specialist (#2):** Evaluates EMA stack, VWAP, MACD histogram, RSI, Bollinger %B, and Fibonacci swing retracements (`0.382 / 0.50 / 0.618`) in regime context.
3. **News & Global Intelligence (#3):** Monitors live RSS streams (`Economic Times`, `LiveMint`, `Moneycontrol`, `RBI Press Releases`, `Google News India`), filters stale headlines (`>36h`), tags source reliability (`OFFICIAL_HIGH` / `TIER1_MEDIA`), and computes relevance-weighted catalyst scores.
4. **Options Chain Specialist (#4):** Queries Upstox `/v2/option/chain` -> DhanHQ `/v2/optionchain` -> NSE Option Chain API, computes Black-Scholes Greeks (`Delta`, `Gamma`, `Theta`, `Vega`), Max Pain, Call/Put OI Walls, PCR, IV Percentile, and Long/Short Buildup. **Zero Fabrication Policy:** explicitly marks data unavailable rather than inventing fake strikes.
5. **Volume & Order Flow Analyst (#5):** Monitors 20-bar Relative Volume (RVOL), candle close range position, VWAP skew, and posts challenges against low-volume false breakouts.
6. **Quantitative Research & Strategy (#6):** Compares 4 NSE engines (`NSE_EMA_MOMENTUM`, `NSE_ORB_VWAP_ALPHA`, `NSE_FVG_INSTITUTIONAL`, `NSE_OPT_REGIME_SPREAD`) using Walk-Forward Out-of-Sample stability, Sortino Ratio, Recovery Factor, and 250-run Monte Carlo simulations.
7. **Market Sentiment & Behavioural Analyst (#7):** Computes NSE bluechip Advance/Decline breadth %, India VIX fear/complacency extremes, and flags contrarian divergence.
8. **Risk Management Agent (#8 — Deterministic Veto):** Independent hard gate checking minimum candle history, ATR/price sanity, India VIX extreme cutoff (`>= 26`), and per-trade capital risk cap (`<= 2.5%`). Cannot be overridden by CIO or LLM narrative.
9. **Backtesting & Performance Auditor (#9):** Validates statutory charges (Brokerage, STT, Exchange Txn, GST, SEBI, Stamp Duty) and flags overfit or negative-expectancy candidates.
10. **Chief Investment Officer (#10):** Synthesizes reliability-weighted evidence across Agents #1–#9, publishes Inter-Agent Challenge logs, Final Action (`BUY`, `SELL`, `WAIT`, `NO_TRADE`, `OPTIONS_IRON_CONDOR`, `BULL_PUT_SPREAD`, `BEAR_CALL_SPREAD`), Entry Trigger, SL, Target 1, Target 2, Position Size, and Rationales.

## 3. API Architecture
- `POST /api/india/council`: Access-code authenticated 10-agent live orchestration + Supabase `INDIA_COUNCIL` audit record.
- `POST /api/india/backtest`: Subscription-gated (`PRO+`) honest NSE backtester supporting `1m`–`1wk` timeframes, Walk-Forward OOS, and Monte Carlo.
- `POST /api/india/execute`: Idempotent broker order router supporting `PAPER`, `MANUAL_APPROVAL`, and `SEMI_AUTO` (`PREMIUM+`) with kill-switch and Risk Guardian enforcement.
- `GET/POST /api/brokers/test` & `/api/brokers/sync`: Encrypted/masked multi-tenant vault supporting Zerodha, Upstox, DhanHQ, Angel One, OpenAlgo, Delta, MetaTrader 5.

## 4. Indian Regulatory Compliance & Commercialization Roadmap
- **Tiers:** `BASIC` -> `PRO` -> `PREMIUM` -> `INSTITUTIONAL` managed in `/admin` (`plan_tier`) and enforced server-side (`isPlanTierAtLeast`).
- **Compliance Gates Before Public Launch:**
  1. Complete SEBI Retail Algorithmic Trading review (Static IP whitelisting, unique Exchange Algo ID tagging, white-box/black-box broker registration).
  2. Obtain specialized Indian securities counsel sign-off distinguishing SaaS technical tooling from SEBI Research Analyst / Investment Adviser activities.
  3. Enable payment gateway settlement webhooks + 2FA TOTP verification before switching `LIVE_TRADING_ENABLED=true`.

## 5. Local Windows Deployment
```powershell
cd C:\Users\nitin\Myalgo
Copy-Item .env.example .env.local
npm install
npm run build
npm run start
```
Open `http://localhost:3000/quant-india` for the **AI Quant India 10-Agent War Room**, `/brokers` for Upstox/Zerodha/Dhan/Angel/OpenAlgo keys, `/admin` for SaaS Plan & Access Code issuing, and `/rbac-demo` for the 4-Tier Governance prototype.

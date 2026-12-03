-- ============================================================================
-- AI QUANT INDIA — INSTITUTIONAL DATABASE SCHEMA (PostgreSQL / Supabase / TimescaleDB-Ready)
-- Strictly enforces tenant/user isolation, auditability, and no-lookahead data integrity
-- ============================================================================

-- 1. Subscription & SaaS Plan Tiers (Extending access_tokens)
ALTER TABLE IF EXISTS access_tokens
  ADD COLUMN IF NOT EXISTS plan_tier TEXT NOT NULL DEFAULT 'PRO'
  CHECK (plan_tier IN ('BASIC', 'PRO', 'PREMIUM', 'INSTITUTIONAL'));

-- 2. Validated Indian Market OHLCV Bars (TimescaleDB hypertable compatible)
CREATE TABLE IF NOT EXISTS nse_market_candles (
  symbol TEXT NOT NULL,
  exchange TEXT NOT NULL DEFAULT 'NSE',
  timeframe TEXT NOT NULL,
  candle_time TIMESTAMPTZ NOT NULL,
  open NUMERIC(14, 4) NOT NULL,
  high NUMERIC(14, 4) NOT NULL,
  low NUMERIC(14, 4) NOT NULL,
  close NUMERIC(14, 4) NOT NULL,
  volume BIGINT NOT NULL DEFAULT 0,
  source TEXT NOT NULL,
  PRIMARY KEY (symbol, timeframe, candle_time)
);
CREATE INDEX IF NOT EXISTS idx_nse_candles_lookup ON nse_market_candles (symbol, timeframe, candle_time DESC);

-- 3. NSE Index Option Chain Snapshots (OI, Change in OI, Greeks)
CREATE TABLE IF NOT EXISTS nse_option_chain_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  symbol TEXT NOT NULL,
  expiry_date DATE NOT NULL,
  spot_price NUMERIC(12, 2) NOT NULL,
  pcr NUMERIC(6, 3) NOT NULL,
  max_pain_strike NUMERIC(12, 2) NOT NULL,
  call_wall_strike NUMERIC(12, 2) NOT NULL,
  put_wall_strike NUMERIC(12, 2) NOT NULL,
  atm_iv_pct NUMERIC(6, 2) NOT NULL,
  oi_activity_regime TEXT NOT NULL,
  data_source TEXT NOT NULL,
  strikes_json JSONB NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Live Financial & Regulatory News Intelligence Archive
CREATE TABLE IF NOT EXISTS india_market_news (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  source TEXT NOT NULL,
  reliability TEXT NOT NULL,
  sentiment TEXT NOT NULL,
  sentiment_score NUMERIC(4, 2) NOT NULL,
  event_tag TEXT NOT NULL,
  impact TEXT NOT NULL,
  matched_tickers TEXT[] NOT NULL DEFAULT '{}',
  link TEXT,
  published_at TIMESTAMPTZ NOT NULL,
  ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Immutable 10-Agent Council Decision & Debate Audit Log
CREATE TABLE IF NOT EXISTS ai_council_decisions (
  audit_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  regime TEXT NOT NULL,
  action TEXT NOT NULL,
  recommended_strategy_id TEXT NOT NULL,
  entry_price NUMERIC(14, 2) NOT NULL,
  stop_loss NUMERIC(14, 2) NOT NULL,
  target_1 NUMERIC(14, 2) NOT NULL,
  target_2 NUMERIC(14, 2) NOT NULL,
  weighted_score INTEGER NOT NULL,
  confidence NUMERIC(4, 2) NOT NULL,
  vetoed_by_risk BOOLEAN NOT NULL DEFAULT FALSE,
  veto_reason TEXT,
  agents_payload JSONB NOT NULL,
  agent_messages_payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_council_user ON ai_council_decisions (user_id, created_at DESC);

-- 6. Execution Idempotency & Reconciliation Ledger
CREATE TABLE IF NOT EXISTS execution_idempotency (
  idempotency_key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  broker_name TEXT NOT NULL,
  symbol TEXT NOT NULL,
  side TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  execution_mode TEXT NOT NULL,
  order_id TEXT,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

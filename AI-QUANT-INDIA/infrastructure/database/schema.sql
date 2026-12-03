-- PostgreSQL / TimescaleDB Schema for AI-QUANT-INDIA
CREATE TABLE IF NOT EXISTS ohlcv_candles (
  symbol TEXT NOT NULL,
  exchange TEXT NOT NULL DEFAULT 'NSE',
  timeframe TEXT NOT NULL,
  ts TIMESTAMPTZ NOT NULL,
  open NUMERIC(14, 4) NOT NULL,
  high NUMERIC(14, 4) NOT NULL,
  low NUMERIC(14, 4) NOT NULL,
  close NUMERIC(14, 4) NOT NULL,
  volume BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (symbol, timeframe, ts)
);

CREATE TABLE IF NOT EXISTS council_decisions (
  id BIGSERIAL PRIMARY KEY,
  workspace_mode TEXT NOT NULL,
  symbol TEXT NOT NULL,
  action TEXT NOT NULL,
  weighted_score INTEGER NOT NULL,
  risk_veto BOOLEAN NOT NULL,
  agents_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders_audit (
  idempotency_key TEXT PRIMARY KEY,
  workspace_mode TEXT NOT NULL,
  algo_tag TEXT NOT NULL,
  broker TEXT NOT NULL,
  symbol TEXT NOT NULL,
  side TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

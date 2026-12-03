"""
Honest Bar-by-Bar Indian Market Intraday Backtester (No Lookahead, Conservative Ties, Full Statutory Costs).
"""
from __future__ import annotations
from dataclasses import dataclass
import math
import numpy as np
import pandas as pd
from backend.strategies.nse_strategies import generate_ema_momentum_signals


@dataclass
class StrategyParams:
    capital: float = 300_000.0
    risk_per_trade_pct: float = 0.5
    max_leverage: float = 3.0
    max_trades_per_day: int = 3
    max_daily_loss_pct: float = 1.5
    stop_atr_mult: float = 1.5
    trail_atr_mult: float = 2.0
    target_rr: float = 2.0
    slippage_pct: float = 0.02
    segment: str = "EQUITY_INTRADAY"  # EQUITY_INTRADAY | INDEX_FUTURES | OPTIONS
    last_entry_time: str = "14:45"
    square_off_time: str = "15:15"


def indian_statutory_charges(buy_val: float, sell_val: float, segment: str) -> float:
    turnover = buy_val + sell_val
    brokerage = min(20.0, buy_val * 0.0003) + min(20.0, sell_val * 0.0003)
    stt = (
        sell_val * 0.001
        if segment == "OPTIONS"
        else sell_val * 0.0002
        if segment == "INDEX_FUTURES"
        else sell_val * 0.00025
    )
    exch = turnover * (0.00035 if segment == "OPTIONS" else 0.000019 if segment == "INDEX_FUTURES" else 0.0000325)
    sebi = turnover * 0.000001
    stamp = buy_val * (0.00002 if segment == "INDEX_FUTURES" else 0.00003)
    gst = 0.18 * (brokerage + exch + sebi)
    return round(brokerage + stt + exch + sebi + stamp + gst, 2)


def generate_sample_nse_data(days: int = 25, seed: int = 42) -> pd.DataFrame:
    """Deterministic test fixture generator strictly for unit verification, never for judging real edge."""
    rng = np.random.default_rng(seed)
    rows, price = [], 2500.0
    for day in pd.bdate_range("2026-06-01", periods=days):
        drift = rng.choice([-1, 0, 1]) * 0.00015
        for ts in pd.date_range(day + pd.Timedelta(hours=9, minutes=15), periods=75, freq="5min"):
            o = price
            c = o * (1 + drift + rng.normal(0, 0.0014))
            h = max(o, c) * (1 + abs(rng.normal(0, 0.0005)))
            l = min(o, c) * (1 - abs(rng.normal(0, 0.0005)))
            rows.append((ts, o, h, l, c, int(rng.integers(2500, 18000))))
            price = c
    return pd.DataFrame(rows, columns=["datetime", "open", "high", "low", "close", "volume"]).set_index("datetime")


def run_honest_backtest(df: pd.DataFrame, p: StrategyParams) -> tuple[pd.DataFrame, dict]:
    d = generate_ema_momentum_signals(df)
    last_entry = pd.Timestamp(p.last_entry_time).time()
    sq_off = pd.Timestamp(p.square_off_time).time()

    equity = p.capital
    trades, pos = [], None
    cur_day, day_trades, day_pnl = None, 0, 0.0
    idx = d.index
    O, H, L, C = d["open"].values, d["high"].values, d["low"].values, d["close"].values
    SIG, ATR = d["signal"].values, d["atr"].values

    def close_trade(i: int, raw_px: float, reason: str) -> None:
        nonlocal equity, pos, day_pnl
        s = pos["side"]
        exit_px = raw_px * (1 - s * p.slippage_pct / 100)
        buy_v = (pos["entry"] if s == 1 else exit_px) * pos["qty"]
        sell_v = (exit_px if s == 1 else pos["entry"]) * pos["qty"]
        costs = indian_statutory_charges(buy_v, sell_v, p.segment)
        net = s * (exit_px - pos["entry"]) * pos["qty"] - costs
        equity += net
        day_pnl += net
        trades.append({
            "entry_time": str(pos["time"]),
            "exit_time": str(idx[i]),
            "side": "LONG" if s == 1 else "SHORT",
            "qty": pos["qty"],
            "entry": round(pos["entry"], 2),
            "exit": round(exit_px, 2),
            "costs": costs,
            "net_pnl": round(net, 2),
            "reason": reason,
        })
        pos = None

    for i in range(1, len(d)):
        ts = idx[i]
        if ts.date() != cur_day:
            if pos:
                close_trade(i - 1, C[i - 1], "EOD")
            cur_day, day_trades, day_pnl = ts.date(), 0, 0.0

        if (
            pos is None
            and SIG[i - 1] != 0
            and idx[i - 1].date() == ts.date()
            and ts.time() <= last_entry
            and day_trades < p.max_trades_per_day
            and day_pnl > -p.capital * p.max_daily_loss_pct / 100
            and not math.isnan(ATR[i - 1])
            and ATR[i - 1] > 0
        ):
            s = int(SIG[i - 1])
            entry_px = O[i] * (1 + s * p.slippage_pct / 100)
            risk_ps = p.stop_atr_mult * ATR[i - 1]
            qty = int((equity * p.risk_per_trade_pct / 100) // risk_ps)
            qty = min(qty, int(equity * p.max_leverage // entry_px))
            if qty >= 1:
                pos = {
                    "side": s,
                    "entry": entry_px,
                    "qty": qty,
                    "time": ts,
                    "stop": entry_px - s * risk_ps,
                    "target": entry_px + s * risk_ps * p.target_rr,
                }
                day_trades += 1

        if pos:
            s = pos["side"]
            if ts.time() >= sq_off:
                close_trade(i, O[i], "SQUARE_OFF")
                continue
            stop_hit = L[i] <= pos["stop"] if s == 1 else H[i] >= pos["stop"]
            tgt_hit = H[i] >= pos["target"] if s == 1 else L[i] <= pos["target"]
            if stop_hit:
                fill = min(O[i], pos["stop"]) if s == 1 else max(O[i], pos["stop"])
                close_trade(i, fill, "STOP")
            elif tgt_hit:
                close_trade(i, pos["target"], "TARGET")
            else:
                trail = C[i] - s * p.trail_atr_mult * ATR[i]
                pos["stop"] = max(pos["stop"], trail) if s == 1 else min(pos["stop"], trail)

    if pos:
        close_trade(len(d) - 1, C[-1], "END")

    tdf = pd.DataFrame(trades)
    if tdf.empty:
        return tdf, {"trades": 0, "net_pnl": 0.0, "profit_factor": 0.0}
    wins = tdf[tdf["net_pnl"] > 0]["net_pnl"]
    losses = tdf[tdf["net_pnl"] <= 0]["net_pnl"]
    pf = round(wins.sum() / abs(losses.sum()), 2) if losses.sum() != 0 else 99.0
    return tdf, {
        "trades": len(tdf),
        "net_pnl": round(tdf["net_pnl"].sum(), 2),
        "total_costs": round(tdf["costs"].sum(), 2),
        "win_rate_pct": round(len(wins) / len(tdf) * 100, 1),
        "profit_factor": pf,
    }

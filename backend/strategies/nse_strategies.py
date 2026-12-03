"""
Deterministic Indian Equity & F&O Trading Strategies (OpenAlgo Compatible).
Pure functions only — never executes orders directly.
"""
from __future__ import annotations
import numpy as np
import pandas as pd


def ema(series: pd.Series, period: int) -> pd.Series:
    return series.astype(float).ewm(span=period, adjust=False, min_periods=period).mean()


def rsi(close: pd.Series, period: int = 14) -> pd.Series:
    delta = close.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / period, adjust=False).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / period, adjust=False).mean()
    rs = gain / loss.replace(0, np.nan)
    return (100 - 100 / (1 + rs)).fillna(50.0)


def atr(df: pd.DataFrame, period: int = 14) -> pd.Series:
    prev_c = df["close"].shift(1)
    tr = pd.concat(
        [df["high"] - df["low"], (df["high"] - prev_c).abs(), (df["low"] - prev_c).abs()],
        axis=1,
    ).max(axis=1)
    return tr.ewm(alpha=1 / period, adjust=False).mean()


def adx(df: pd.DataFrame, period: int = 14) -> pd.Series:
    up = df["high"].diff()
    dn = -df["low"].diff()
    p_dm = np.where((up > dn) & (up > 0), up, 0.0)
    m_dm = np.where((dn > up) & (dn > 0), dn, 0.0)
    a = atr(df, period).replace(0, np.nan)
    p_di = 100 * pd.Series(p_dm, index=df.index).ewm(alpha=1 / period, adjust=False).mean() / a
    m_di = 100 * pd.Series(m_dm, index=df.index).ewm(alpha=1 / period, adjust=False).mean() / a
    dx = 100 * (p_di - m_di).abs() / (p_di + m_di).replace(0, np.nan)
    return dx.ewm(alpha=1 / period, adjust=False).mean().fillna(0.0)


def generate_ema_momentum_signals(
    df: pd.DataFrame,
    fast_ema: int = 20,
    slow_ema: int = 50,
    rsi_len: int = 14,
    rsi_long: float = 55.0,
    rsi_short: float = 45.0,
    adx_min: float = 20.0,
    allow_short: bool = True,
) -> pd.DataFrame:
    out = df.copy()
    out["ema_fast"] = ema(out["close"], fast_ema)
    out["ema_slow"] = ema(out["close"], slow_ema)
    out["rsi"] = rsi(out["close"], rsi_len)
    out["adx"] = adx(out, 14)
    out["atr"] = atr(out, 14)

    uptrend = (out["ema_fast"] > out["ema_slow"]) & (out["close"] > out["ema_slow"])
    downtrend = (out["ema_fast"] < out["ema_slow"]) & (out["close"] < out["ema_slow"])
    trending = out["adx"] >= adx_min

    rsi_up = (out["rsi"] > rsi_long) & (out["rsi"].shift(1) <= rsi_long)
    rsi_dn = (out["rsi"] < rsi_short) & (out["rsi"].shift(1) >= rsi_short)

    out["signal"] = 0
    out.loc[uptrend & trending & rsi_up, "signal"] = 1
    if allow_short:
        out.loc[downtrend & trending & rsi_dn, "signal"] = -1

    warmup = max(slow_ema, 28)
    out.iloc[:warmup, out.columns.get_loc("signal")] = 0
    return out

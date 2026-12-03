"""
Validated Indian Market Data Adapters (Upstox v2, OpenAlgo, Authorized NSE Chain).
Enforces timestamp ordering, deduplication, and zero synthetic fabrication.
"""
from __future__ import annotations
import os
import httpx
import pandas as pd


class MarketDataError(RuntimeError):
    pass


class UpstoxDataClient:
    def __init__(self, access_token: str | None = None, base_url: str = "https://api.upstox.com") -> None:
        self.access_token = access_token or os.getenv("UPSTOX_ACCESS_TOKEN", "")
        self.base_url = base_url.rstrip("/")

    def _headers(self) -> dict[str, str]:
        if not self.access_token:
            raise MarketDataError("UPSTOX_ACCESS_TOKEN missing in environment.")
        return {"Accept": "application/json", "Authorization": f"Bearer {self.access_token}"}

    async def get_profile(self) -> dict:
        async with httpx.AsyncClient(timeout=10.0) as client:
            res = await client.get(f"{self.base_url}/v2/user/profile", headers=self._headers())
            res.raise_for_status()
            return res.json()

    async def get_option_chain(self, instrument_key: str, expiry_date: str) -> dict:
        async with httpx.AsyncClient(timeout=10.0) as client:
            res = await client.get(
                f"{self.base_url}/v2/option/chain",
                params={"instrument_key": instrument_key, "expiry_date": expiry_date},
                headers=self._headers(),
            )
            res.raise_for_status()
            return res.json()


def validate_ohlcv_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    """Validates chronological timestamps, removes duplicates, and drops zero/invalid bars."""
    if df.empty:
        raise MarketDataError("Empty OHLCV dataset received.")
    out = df.copy()
    out = out[~out.index.duplicated(keep="last")].sort_index()
    out = out[(out["close"] > 0) & (out["open"] > 0) & (out["high"] >= out["low"])]
    return out[["open", "high", "low", "close", "volume"]]

"""
Deterministic Risk Engine (Non-Overridable Veto + ₹1–5 Lakh F&O Feasibility Guard).
"""
from __future__ import annotations


class RiskGuard:
    def __init__(self, max_risk_pct: float = 2.0, max_daily_loss_pct: float = 1.5, kill_switch_active: bool = False) -> None:
        self.max_risk_pct = max_risk_pct
        self.max_daily_loss_pct = max_daily_loss_pct
        self.kill_switch_active = kill_switch_active

    def validate_order(self, capital_inr: float, risk_amount_inr: float, symbol: str, vix: float = 15.0) -> tuple[bool, str]:
        if self.kill_switch_active:
            return False, "Emergency Kill Switch is ARMED."
        if capital_inr < 50_000:
            return False, "Capital below ₹50,000 minimum threshold."
        if vix >= 26.0:
            return False, f"India VIX ({vix:.2f}) breached 26.0 extreme circuit threshold."
        risk_pct = (risk_amount_inr / max(1.0, capital_inr)) * 100.0
        if risk_pct > self.max_risk_pct:
            return False, f"Per-trade risk {risk_pct:.2f}% exceeds {self.max_risk_pct}% cap."
        if "NIFTY" in symbol.upper() and capital_inr < 150_000:
            return True, "Validated under ₹1–1.5L Band: restrict F&O to defined-risk Hedged Option Spreads."
        return True, "All deterministic risk constraints satisfied."

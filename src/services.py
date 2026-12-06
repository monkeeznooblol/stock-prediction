import asyncio
import json
from urllib.parse import urlencode

try:
    from .analysis import fundamental_analysis, technical_analysis
except ImportError:
    from analysis import fundamental_analysis, technical_analysis

FMP_BASE = "https://financialmodelingprep.com/stable"


class ProviderError(Exception):
    pass


async def js_fetch_json(url, headers=None, method="GET", body=None):
    """Cloudflare Python Workers adapter for the Web Fetch API."""
    try:
        from js import fetch
        from pyodide.ffi import to_js
    except ImportError as exc:
        raise ProviderError("Cloudflare JS fetch runtime is unavailable") from exc

    init = {"method": method, "headers": headers or {}}
    if body is not None:
        init["body"] = body
    response = await fetch(url, to_js(init))
    text = str(await response.text())
    if not response.ok:
        raise ProviderError(f"upstream returned HTTP {response.status}")
    try:
        return json.loads(text)
    except json.JSONDecodeError as exc:
        raise ProviderError("upstream returned invalid JSON") from exc


class FMPClient:
    def __init__(self, api_key, fetch_json=js_fetch_json):
        if not api_key:
            raise ProviderError("FMP_API_KEY is not configured")
        self.api_key = api_key
        self.fetch_json = fetch_json

    async def get(self, path, **params):
        query = {"apikey": self.api_key, **params}
        url = f"{FMP_BASE}/{path}?{urlencode(query)}"
        return await self.fetch_json(url)

    async def historical(self, ticker, limit=30):
        data = await self.get("historical-price-eod/full", symbol=ticker)
        if isinstance(data, dict):
            data = data.get("historical", data)
        if not isinstance(data, list):
            raise ProviderError("unexpected historical provider response")
        return data[:limit]

    async def financials(self, ticker, limit=5):
        common = {"symbol": ticker, "limit": limit}
        income, balance, cash = await asyncio.gather(
            self.get("income-statement", **common),
            self.get("balance-sheet-statement", **common),
            self.get("cash-flow-statement", **common),
        )
        return {
            "ticker": ticker,
            "income_statement": income if isinstance(income, list) else [],
            "balance_sheet": balance if isinstance(balance, list) else [],
            "cash_flow_statement": cash if isinstance(cash, list) else [],
        }

    async def market(self, ticker):
        quote, profile, ratios, historical = await asyncio.gather(
            self.get("quote", symbol=ticker),
            self.get("profile", symbol=ticker),
            self.get("ratios", symbol=ticker, limit=1),
            self.historical(ticker, 30),
        )
        return {
            "ticker": ticker,
            "quote": quote,
            "profile": profile,
            "ratios": ratios,
            "historical": historical,
        }


def recommendation_from_metrics(technical, fundamental):
    score = 0
    trend = technical.get("trend")
    if trend == "up":
        score += 1
    elif trend == "down":
        score -= 1
    ratio = fundamental.get("current_ratio")
    if ratio is not None:
        score += 1 if ratio >= 1 else -1
    debt = fundamental.get("debt_to_capital")
    if debt is not None:
        score -= 1 if debt > 0.6 else 0
    if score >= 2:
        return "buy"
    if score <= -2:
        return "sell"
    return "neutral"


async def build_analysis(ticker, historical, balance_sheet, cash_flow, provider="fmp"):
    technical = technical_analysis(historical)
    fundamental = fundamental_analysis(balance_sheet, cash_flow)
    recommendation = recommendation_from_metrics(technical, fundamental)
    trend_text = technical["trend"]
    summary = f"{recommendation} — {ticker} shows a {trend_text} technical trend."
    rationale = [
        f"Latest close: {technical['latest_close'] if technical['latest_close'] is not None else 'unavailable'}",
        f"30-day moving average: {technical['moving_average_30d'] if technical['moving_average_30d'] is not None else 'unavailable'}",
        f"Current ratio: {fundamental['current_ratio'] if fundamental['current_ratio'] is not None else 'unavailable'}",
        f"Debt-to-capital: {fundamental['debt_to_capital'] if fundamental['debt_to_capital'] is not None else 'unavailable'}",
    ]
    return {
        "ticker": ticker,
        "recommendation": recommendation,
        "summary": summary,
        "rationale": rationale,
        "technical": technical,
        "fundamental": fundamental,
        "provider": provider,
    }


async def gemini_analysis(api_key, model, ticker, prompt, fetch_json=js_fetch_json):
    if not api_key:
        return None
    model_name = model or "gemini-flash-latest"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent"
    body = json.dumps({
        "systemInstruction": {
            "parts": [{
                "text": "Analyze US stocks. Start with buy, sell, or neutral. Do not provide HTML."
            }]
        },
        "contents": [{
            "role": "user",
            "parts": [{"text": prompt or f"Please analyze {ticker}"}],
        }],
        "generationConfig": {"temperature": 0},
    })
    try:
        data = await fetch_json(url, {
            "x-goog-api-key": api_key,
            "Content-Type": "application/json",
        }, "POST", body)
    except ProviderError:
        return None
    candidates = data.get("candidates") if isinstance(data, dict) else None
    if not candidates:
        return None
    parts = candidates[0].get("content", {}).get("parts", [])
    text = "".join(part.get("text", "") for part in parts if isinstance(part, dict))
    return text.strip() or None

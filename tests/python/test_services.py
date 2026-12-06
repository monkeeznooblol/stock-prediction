import asyncio

from src.services import FMPClient, gemini_analysis, recommendation_from_metrics


def test_recommendation_is_normalized():
    buy = recommendation_from_metrics({"trend": "up"}, {"current_ratio": 2, "debt_to_capital": 0.2})
    sell = recommendation_from_metrics({"trend": "down"}, {"current_ratio": 0.8, "debt_to_capital": 0.8})
    assert buy in {"buy", "neutral", "sell"}
    assert sell in {"buy", "neutral", "sell"}


def test_fmp_financials_shape():
    async def fake_fetch(url, headers=None, method="GET", body=None):
        if "income-statement" in url:
            return [{"revenue": 100}]
        if "balance-sheet" in url:
            return [{"totalCurrentAssets": 50}]
        return [{"operatingCashFlow": 25}]

    async def run():
        client = FMPClient("test-only", fetch_json=fake_fetch)
        return await client.financials("AAPL", 5)

    data = asyncio.run(run())
    assert data["ticker"] == "AAPL"
    assert data["income_statement"] == [{"revenue": 100}]
    assert data["balance_sheet"] == [{"totalCurrentAssets": 50}]
    assert data["cash_flow_statement"] == [{"operatingCashFlow": 25}]


def test_gemini_uses_latest_alias_and_extracts_text():
    captured = {}

    async def fake_fetch(url, headers=None, method="GET", body=None):
        captured.update(url=url, headers=headers, method=method, body=body)
        return {
            "candidates": [{
                "content": {"parts": [{"text": "buy — AAPL is trending up"}]}
            }]
        }

    async def run():
        return await gemini_analysis("test-key", None, "AAPL", None, fetch_json=fake_fetch)

    text = asyncio.run(run())
    assert text == "buy — AAPL is trending up"
    assert "gemini-flash-latest" in captured["url"]
    assert captured["headers"]["x-goog-api-key"] == "test-key"
    assert captured["method"] == "POST"

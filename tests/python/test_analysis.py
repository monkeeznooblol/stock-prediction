from src.analysis import debt_to_capital, current_ratio, technical_analysis
from src.config import bounded_int, normalize_ticker


def test_normalize_ticker():
    assert normalize_ticker(" aapl ") == "AAPL"
    assert normalize_ticker("<script>") is None


def test_bounded_int():
    assert bounded_int(None, 30, 1, 365) == 30
    assert bounded_int("30", 30, 1, 365) == 30
    try:
        bounded_int("999", 30, 1, 365)
    except ValueError:
        pass
    else:
        raise AssertionError("out-of-range value accepted")


def test_technical_analysis_uses_latest_close_and_30d_window():
    historical = [{"close": value} for value in range(31, 0, -1)]
    result = technical_analysis(historical)
    assert result["latest_close"] == 31
    assert result["moving_average_30d"] == 16.5
    assert result["trend"] == "up"


def test_fundamental_ratios():
    balance = [{
        "totalCurrentAssets": 150,
        "totalCurrentLiabilities": 100,
        "totalDebt": 40,
        "totalStockholdersEquity": 60,
    }]
    assert current_ratio(balance) == 1.5
    assert debt_to_capital(balance) == 0.4


def test_missing_fundamental_values_return_none():
    assert current_ratio([]) is None
    assert debt_to_capital([{"totalDebt": 40}]) is None

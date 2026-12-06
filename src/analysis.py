from statistics import mean


def number(value):
    if value is None or isinstance(value, bool):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def technical_analysis(historical):
    closes = []
    for row in historical or []:
        close = number(row.get("close") if isinstance(row, dict) else None)
        if close is not None:
            closes.append(close)
    if not closes:
        return {"latest_close": None, "moving_average_30d": None, "trend": "unknown"}
    recent = closes[:30]
    latest = recent[0]
    moving_average = round(mean(recent), 4)
    oldest = recent[-1]
    trend = "up" if latest > oldest else "down" if latest < oldest else "flat"
    return {"latest_close": round(latest, 4), "moving_average_30d": moving_average, "trend": trend}


def current_ratio(balance_sheet):
    if not balance_sheet:
        return None
    row = balance_sheet[0]
    current_assets = number(row.get("totalCurrentAssets"))
    current_liabilities = number(row.get("totalCurrentLiabilities"))
    if current_assets is None or current_liabilities in (None, 0):
        return None
    return round(current_assets / current_liabilities, 4)


def debt_to_capital(balance_sheet):
    if not balance_sheet:
        return None
    row = balance_sheet[0]
    debt = number(row.get("totalDebt"))
    equity = number(row.get("totalStockholdersEquity"))
    if debt is None:
        debt = number(row.get("shortTermDebt"))
        long_term = number(row.get("longTermDebt"))
        if long_term is not None:
            debt = (debt or 0) + long_term
    if debt is None or equity is None:
        return None
    denominator = debt + equity
    if denominator == 0:
        return None
    return round(debt / denominator, 4)


def cash_flow_metrics(cash_flow):
    if not cash_flow:
        return {"operating_cash_flow": None, "free_cash_flow": None}
    row = cash_flow[0]
    return {
        "operating_cash_flow": number(row.get("operatingCashFlow")),
        "free_cash_flow": number(row.get("freeCashFlow")),
    }


def fundamental_analysis(balance_sheet, cash_flow):
    return {
        "current_ratio": current_ratio(balance_sheet),
        "debt_to_capital": debt_to_capital(balance_sheet),
        **cash_flow_metrics(cash_flow),
    }

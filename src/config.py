import os
import re

TICKER_PATTERN = re.compile(r"^[A-Z][A-Z0-9.-]{0,9}$")


def normalize_ticker(value):
    if not isinstance(value, str):
        return None
    ticker = value.strip().upper()
    return ticker if TICKER_PATTERN.fullmatch(ticker) else None


def allowed_origins(env=None):
    raw = ""
    if env is not None:
        try:
            raw = str(env.ALLOWED_ORIGINS)
        except Exception:
            try:
                raw = str(env.get("ALLOWED_ORIGINS", ""))
            except Exception:
                raw = ""
    if not raw:
        raw = os.getenv("ALLOWED_ORIGINS", "")
    if not raw:
        raw = "https://stock-prediction-henna.vercel.app,https://monkeeznooblol.github.io"
    return {item.strip().rstrip("/") for item in raw.split(",") if item.strip()}


def cors_origin(request_origin, env=None):
    origins = allowed_origins(env)
    if request_origin and request_origin.rstrip("/") in origins:
        return request_origin
    return None


def bounded_int(value, default, minimum, maximum):
    try:
        number = int(value)
    except (TypeError, ValueError):
        if value is None:
            return default
        raise ValueError("value must be an integer")
    if number < minimum or number > maximum:
        raise ValueError(f"value must be between {minimum} and {maximum}")
    return number

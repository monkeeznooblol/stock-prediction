import json
from urllib.parse import parse_qs, urlparse

try:
    from .config import bounded_int, cors_origin, normalize_ticker
    from .services import FMPClient, ProviderError, build_analysis, gemini_analysis
except ImportError:
    from config import bounded_int, cors_origin, normalize_ticker
    from services import FMPClient, ProviderError, build_analysis, gemini_analysis

VERSION = "1.0.0"


def env_value(env, name, default=""):
    if env is None:
        return default
    try:
        value = getattr(env, name)
        if value is not None:
            return str(value)
    except Exception:
        pass
    try:
        value = env[name]
        if value is not None:
            return str(value)
    except Exception:
        pass
    try:
        value = env.get(name)
        return str(value) if value is not None else default
    except Exception:
        return default


def json_response(payload, status=200, origin=None):
    try:
        from js import Response, Headers
        from pyodide.ffi import to_js
        headers = Headers.new(to_js({
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store" if status >= 400 else "public, max-age=60",
        }))
        if origin:
            headers.set("access-control-allow-origin", origin)
        headers.set("vary", "Origin")
        return Response.new(json.dumps(payload), to_js({"status": status, "headers": headers}))
    except ImportError:
        return {"status": status, "payload": payload, "origin": origin}


def error_response(code, message, status, origin=None):
    return json_response({"error": {"code": code, "message": message}}, status, origin)


def cors_preflight(origin):
    try:
        from js import Response, Headers
        from pyodide.ffi import to_js
        headers = Headers.new(to_js({
            "access-control-allow-origin": origin,
            "access-control-allow-methods": "GET, POST, OPTIONS",
            "access-control-allow-headers": "Content-Type",
            "vary": "Origin",
            "cache-control": "no-store",
        }))
        return Response.new("", to_js({"status": 204, "headers": headers}))
    except ImportError:
        return {"status": 204, "origin": origin}


async def handle(request, env=None):
    url = str(request.url)
    parsed = urlparse(url)
    path = parsed.path.rstrip("/") or "/"
    method = str(request.method).upper()

    try:
        origin_header = str(request.headers.get("Origin") or "")
    except Exception:
        origin_header = ""
    origin = cors_origin(origin_header, env)

    if method == "OPTIONS":
        if origin:
            return cors_preflight(origin)
        return error_response("cors_origin_not_allowed", "Origin is not allowed", 403)

    if path == "/api/health" and method == "GET":
        return json_response({
            "status": "ok",
            "service": "stock-prediction-api",
            "version": VERSION,
            "bindings": {
                "FMP_API_KEY": bool(env_value(env, "FMP_API_KEY")),
                "GEMINI_API_KEY": bool(env_value(env, "GEMINI_API_KEY")),
            },
        }, origin=origin)

    fmp_key = env_value(env, "FMP_API_KEY")

    if path.startswith("/api/market/") and method == "GET":
        ticker = normalize_ticker(path.split("/")[-1])
        if not ticker:
            return error_response("invalid_ticker", "Provide a valid stock ticker", 400, origin)
        try:
            market = await FMPClient(fmp_key).market(ticker)
            return json_response(market, origin=origin)
        except ProviderError as exc:
            return error_response("provider_error", str(exc), 502, origin)

    if path.startswith("/api/historical/") and method == "GET":
        ticker = normalize_ticker(path.split("/")[-1])
        if not ticker:
            return error_response("invalid_ticker", "Provide a valid stock ticker", 400, origin)
        try:
            days = bounded_int(parse_qs(parsed.query).get("days", ["30"])[0], 30, 1, 365)
            data = await FMPClient(fmp_key).historical(ticker, days)
            return json_response({"ticker": ticker, "historical": data}, origin=origin)
        except ValueError as exc:
            return error_response("invalid_parameter", str(exc), 400, origin)
        except ProviderError as exc:
            return error_response("provider_error", str(exc), 502, origin)

    if path.startswith("/api/financials/") and method == "GET":
        ticker = normalize_ticker(path.split("/")[-1])
        if not ticker:
            return error_response("invalid_ticker", "Provide a valid stock ticker", 400, origin)
        try:
            limit = bounded_int(parse_qs(parsed.query).get("limit", ["5"])[0], 5, 1, 20)
            data = await FMPClient(fmp_key).financials(ticker, limit)
            return json_response(data, origin=origin)
        except ValueError as exc:
            return error_response("invalid_parameter", str(exc), 400, origin)
        except ProviderError as exc:
            return error_response("provider_error", str(exc), 502, origin)

    if path == "/api/analyze" and method == "POST":
        try:
            body = await request.json()
        except Exception:
            return error_response("invalid_json", "Request body must be valid JSON", 400, origin)
        ticker = normalize_ticker(body.get("stock_ticker"))
        if not ticker:
            return error_response("invalid_ticker", "Provide a valid stock ticker", 400, origin)
        try:
            client = FMPClient(fmp_key)
            financials = await client.financials(ticker, 5)
            historical = await client.historical(ticker, 30)
            report = await build_analysis(
                ticker,
                historical,
                financials["balance_sheet"],
                financials["cash_flow_statement"],
            )
            gemini_key = env_value(env, "GEMINI_API_KEY")
            if gemini_key:
                model = env_value(env, "GEMINI_MODEL", "gemini-flash-latest")
                ai_text = await gemini_analysis(gemini_key, model, ticker, body.get("chatInput") or f"Please analyze {ticker}")
                if ai_text:
                    lowered = ai_text.strip().lower()
                    recommendation = next((item for item in ("buy", "sell", "neutral") if lowered.startswith(item)), report["recommendation"])
                    report["recommendation"] = recommendation
                    report["summary"] = ai_text.split("\n", 1)[0][:500]
                    report["provider"] = "gemini"
            return json_response(report, origin=origin)
        except ProviderError as exc:
            return error_response("provider_error", str(exc), 502, origin)

    return error_response("not_found", "Endpoint not found", 404, origin)


async def on_fetch(request, env=None, ctx=None):
    return await handle(request, env)


try:
    from workers import WorkerEntrypoint

    class Default(WorkerEntrypoint):
        async def fetch(self, request, env=None, ctx=None):
            runtime_env = getattr(self, "env", env)
            return await handle(request, runtime_env)
except ImportError:
    pass

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import JSONResponse

from . import devices

COOKIE = "__Host-dashboard"
router = APIRouter()


async def protect(request: Request, call_next):
    path = request.url.path
    writer = request.method == "POST" and path == "/api/notes"
    login = request.method == "POST" and path in ("/api/v1/challenge", "/api/v1/login")
    if path.startswith("/api/") and not writer:
        scheme = "http" if request.url.hostname in ("localhost", "127.0.0.1") else "https"
        origin = f"{scheme}://{request.headers['host']}"
        if request.method != "GET" and request.headers.get("origin") != origin:
            return JSONResponse({"detail": "Invalid origin"}, 403)
        if not login and not devices.authenticated(request.cookies.get(COOKIE, "")):
            return JSONResponse(
                {"detail": "Approval required"}, 401, headers={"Cache-Control": "no-store"}
            )
    response = await call_next(request)
    if path.startswith("/api/"):
        response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Frame-Options"] = "DENY"
    return response


@router.post("/api/v1/challenge")
def challenge(request: Request):
    try:
        data, status = devices.challenge(request.headers.get("X-Device", ""))
    except ValueError:
        raise HTTPException(400) from None
    return JSONResponse(
        {**data, "language": request.app.state.settings.default_language}, status_code=status
    )


@router.post("/api/v1/login")
def login(request: Request):
    token = devices.login(request.headers)
    if not token:
        raise HTTPException(401)
    devices.logout(request.cookies.get(COOKIE, ""))
    response = Response(status_code=204)
    response.set_cookie(
        COOKIE, token, max_age=devices.LIFETIME, httponly=True, secure=True, samesite="strict"
    )
    return response

from collections import OrderedDict
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

load_dotenv()

import detector
import rewriter

ANALYZE_CACHE, REWRITE_CACHE = OrderedDict(), OrderedDict()


def cache_get(cache: OrderedDict, key: str):
    if key in cache:
        cache.move_to_end(key)
        return cache[key]
    return None


def cache_set(cache: OrderedDict, key: str, val: dict):
    cache[key] = val
    cache.move_to_end(key)
    if len(cache) > 1000:
        cache.popitem(last=False)


limiter = Limiter(key_func=get_remote_address)
app = FastAPI(title="Bias Mirror v3 API")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AnalyzeReq(BaseModel):
    text: str = Field(..., min_length=2, max_length=1000)


class RewriteReq(BaseModel):
    text: str = Field(..., min_length=2, max_length=500)
    scores: dict | None = None
    label: str | None = None


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "model": detector.MODEL_ID,
        "labels": detector.LABELS,
        "rewriter_providers": rewriter.active_models(),
    }


@app.post("/api/analyze")
@limiter.limit("60/minute")
def analyze_route(request: Request, req: AnalyzeReq):
    text = " ".join(req.text.strip().split())
    if cached := cache_get(ANALYZE_CACHE, text.lower()):
        return cached
    res = detector.analyze(text)
    cache_set(ANALYZE_CACHE, text.lower(), res)
    return res


@app.post("/api/rewrite")
@limiter.limit("12/minute")
def rewrite_route(request: Request, req: RewriteReq):
    text = " ".join(req.text.strip().split())
    if cached := cache_get(REWRITE_CACHE, text.lower()):
        return cached

    scores = req.scores or detector.analyze(text)["scores"]
    try:
        res = rewriter.rewrite(text, scores)
        cache_set(REWRITE_CACHE, text.lower(), res)
        return res
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Rewrite failed: {e}")
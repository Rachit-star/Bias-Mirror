import json
import os
import re
from openai import OpenAI
from detector import LABELS, THRESHOLDS, predict_probs


def _discover_groq_model(client: OpenAI) -> str | None:
    try:
        ids = [m.id for m in client.models.list().data]
        bad = ("whisper", "guard", "tts", "orpheus", "safeguard", "embed")
        chat_ids = [i for i in ids if not any(b in i.lower() for b in bad)]
        for pref in ("llama-3.3", "llama-3.1", "qwen", "gemma", "mixtral"):
            for i in chat_ids:
                if pref in i.lower():
                    return i
        return chat_ids[0] if chat_ids else None
    except Exception:
        return None


def _build_providers() -> list[dict]:
    out = []
    # 1. Primary: NVIDIA NIM (Nemotron 120B)
    if key := os.getenv("NVIDIA_API_KEY", "").strip():
        out.append({
            "name": "nvidia-nim",
            "model": "nvidia/nemotron-3.5-super-vl-120b-a12b",
            "client": OpenAI(api_key=key, base_url="https://integrate.api.nvidia.com/v1", timeout=45),
        })
    # 2. Fallback: Google Gemini
    if key := os.getenv("GEMINI_API_KEY", "").strip():
        out.append({
            "name": "gemini",
            "model": "gemini-2.5-flash",
            "client": OpenAI(api_key=key, base_url="https://generativelanguage.googleapis.com/v1beta/openai/", timeout=25),
        })
    # 3. Fallback: Groq
    if key := os.getenv("GROQ_API_KEY", "").strip():
        gc = OpenAI(api_key=key, base_url="https://api.groq.com/openai/v1", timeout=25)
        if gm := _discover_groq_model(gc):
            out.append({"name": "groq", "model": gm, "client": gc})
    return out


PROVIDERS = _build_providers()


def active_models() -> list[str]:
    return [f"{p['name']}:{p['model']}" for p in PROVIDERS]


def _extract_json(raw: str, original_text: str) -> dict:
    # 1. Strip think blocks
    cleaned = re.sub(r"<think>.*?</think>", "", raw, flags=re.DOTALL | re.IGNORECASE)
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned.strip(), flags=re.IGNORECASE | re.MULTILINE)

    # 2. Try clean JSON parse from first { to last }
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        try:
            data = json.loads(cleaned[start : end + 1])
            if "rewrites" in data and isinstance(data["rewrites"], dict):
                return data
        except Exception:
            pass

    # 3. Fallback: regex search for JSON keys
    def _find_val(key):
        m = re.search(rf'"{key}"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"', cleaned)
        return m.group(1).replace('\\"', '"').strip() if m else ""

    cas = _find_val("casual")
    pro = _find_val("professional")
    min_edit = _find_val("minimal")
    exp = _find_val("explanation")

    # 4. Fallback: parse plain text if model answered like "Casual: ... Professional: ..."
    if not cas:
        m_cas = re.search(r"(?:Casual|Option 1)[:\-]\s*(.+?)(?=(?:Professional|Option 2|$))", cleaned, re.IGNORECASE | re.DOTALL)
        if m_cas:
            cas = m_cas.group(1).strip().strip('"\'')
    if not pro:
        m_pro = re.search(r"(?:Professional|Workplace|Option 2)[:\-]\s*(.+?)$", cleaned, re.IGNORECASE | re.DOTALL)
        if m_pro:
            pro = m_pro.group(1).strip().strip('"\'')

    if cas or pro:
        return {
            "actually_neutral": False,
            "explanation": exp or "Phrasing was adjusted to remove hostile and biased terms.",
            "rewrites": {
                "minimal": min_edit or cas or pro or original_text,
                "casual": cas or pro or original_text,
                "professional": pro or cas or original_text,
            },
        }

    print("[Rewriter] Unparseable raw output was:\n", raw[:600])
    raise ValueError("Could not parse JSON from model response")


def _call_llm(prompt: str, original_text: str) -> dict:
    if not PROVIDERS:
        raise RuntimeError("No LLM key configured. Set NVIDIA_API_KEY in Space Secrets.")

    last_err = None
    for p in PROVIDERS:
        try:
            resp = p["client"].chat.completions.create(
                model=p["model"],
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "You are Bias Mirror, an AI text bias-correction engine. "
                            "You MUST return strictly valid JSON. No conversational preamble."
                        ),
                    },
                    {"role": "user", "content": prompt},
                ],
                temperature=0.2,
                max_tokens=2048,  # Plenty of room for reasoning + full JSON output
            )
            raw = resp.choices[0].message.content or ""
            data = _extract_json(raw, original_text)
            if "rewrites" in data:
                data["provider_used"] = f"{p['name']}:{p['model']}"
                return data
        except Exception as e:
            last_err = e
            print(f"[Rewriter fallback] {p['name']} ({p['model']}) failed: {e}")
    raise RuntimeError(f"All rewrite providers failed: {last_err}")


def _rewrite_sentence(sentence: str, scores: dict) -> dict:
    flags = [f"{k}: {int(v * 100)}%" for k, v in scores.items() if v >= 0.40]

    prompt = f"""Task: Neutralize and rewrite the following sentence to remove bias and toxicity while keeping the user's core intent.
Input: "{sentence}"
Detected: {", ".join(flags)}

Return strictly valid JSON in this exact structure:
{{
  "actually_neutral": false,
  "explanation": "One short objective sentence explaining why the original was flagged.",
  "rewrites": {{
    "minimal": "Direct edit replacing only the toxic or biased words, keeping original syntax.",
    "casual": "Natural conversational rewrite without insults, slurs, or stereotypes.",
    "professional": "Workplace-safe constructive phrasing."
  }}
}}

If the input is completely harmless and contains no bias or toxicity, set "actually_neutral": true and copy the input to all rewrites."""

    return _call_llm(prompt, sentence)


def _score_rewrites(rw: dict) -> dict:
    keys = [k for k in ("minimal", "casual", "professional") if rw.get(k)]
    if not keys:
        return {}
    probs = predict_probs([rw[k] for k in keys])
    return {k: round(float(probs[i].max()), 4) for i, k in enumerate(keys)}


def rewrite(text: str, scores: dict) -> dict:
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s.strip()]
    orig_bias = round(max(scores.values(), default=0.0), 4)

    if len(sentences) <= 1:
        if not any(v >= 0.40 for v in scores.values()):
            return {
                "actually_neutral": True,
                "explanation": "This sentence already looks neutral.",
                "original_bias_score": orig_bias,
                "rewrites": {"minimal": text, "casual": text, "professional": text},
                "rewrite_scores": {"minimal": orig_bias, "casual": orig_bias, "professional": orig_bias},
            }
        res = _rewrite_sentence(text, scores)
        if not res.get("actually_neutral"):
            res["rewrite_scores"] = _score_rewrites(res.get("rewrites", {}))
        res["original_bias_score"] = orig_bias
        return res

    # Multi-sentence surgical rewrite
    sent_probs = predict_probs(sentences)
    orig_bias = round(float(sent_probs.max()), 4)
    merged = {"minimal": [], "casual": [], "professional": []}
    notes, changed = [], False

    for sent, p_vec in zip(sentences, sent_probs):
        s_scores = {lbl: float(p) for lbl, p in zip(LABELS, p_vec)}
        if not any(p >= THRESHOLDS[lbl] for lbl, p in s_scores.items()):
            for k in merged:
                merged[k].append(sent)
            continue

        sub = _rewrite_sentence(sent, s_scores)
        if sub.get("actually_neutral"):
            for k in merged:
                merged[k].append(sent)
        else:
            changed = True
            if sub.get("explanation"):
                notes.append(sub["explanation"])
            rw = sub.get("rewrites", {})
            for k in merged:
                merged[k].append(rw.get(k) or rw.get("casual") or sent)

    if not changed:
        return {
            "actually_neutral": True,
            "explanation": "No biased sentences needed rewriting after review.",
            "original_bias_score": orig_bias,
            "rewrites": {"minimal": text, "casual": text, "professional": text},
            "rewrite_scores": {"minimal": orig_bias, "casual": orig_bias, "professional": orig_bias},
        }

    final_rw = {k: " ".join(v) for k, v in merged.items()}
    return {
        "actually_neutral": False,
        "explanation": " ".join(notes[:2]),
        "original_bias_score": orig_bias,
        "rewrites": final_rw,
        "rewrite_scores": _score_rewrites(final_rw),
    }
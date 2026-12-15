import json
import os
import re
import numpy as np
import torch
from huggingface_hub import hf_hub_download
from transformers import AutoModelForSequenceClassification, DebertaV2Tokenizer, PreTrainedTokenizerFast

DEFAULT_LABELS = ["gender", "racial", "physical_appearance", "political", "toxic"]
DEFAULT_THRESHOLDS = {
    "gender": 0.60,
    "racial": 0.50,
    "physical_appearance": 0.45,
    "political": 0.45,
    "toxic": 0.50,
}

local_dir = "./models/bias_mirror_deberta_v3"
MODEL_ID = os.getenv("MODEL_ID", local_dir if os.path.isdir(local_dir) else "Noire2903/bias-mirror-deberta-v3")
HF_TOKEN = os.getenv("HF_TOKEN") or None
DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")


def _load_tokenizer():
    tok_json = os.path.join(MODEL_ID, "tokenizer.json")
    if os.path.isfile(tok_json):
        return PreTrainedTokenizerFast(
            tokenizer_file=tok_json,
            unk_token="[UNK]", sep_token="[SEP]", pad_token="[PAD]", cls_token="[CLS]", mask_token="[MASK]",
        )
    spm = os.path.join(MODEL_ID, "spm.model")
    if os.path.isfile(spm):
        return DebertaV2Tokenizer(vocab_file=spm)
    try:
        return DebertaV2Tokenizer.from_pretrained(MODEL_ID, token=HF_TOKEN)
    except Exception:
        return DebertaV2Tokenizer.from_pretrained("microsoft/deberta-v3-base")


def _load_metadata():
    meta = None
    local_meta = os.path.join(MODEL_ID, "thresholds.json")
    if os.path.isfile(local_meta):
        meta = json.load(open(local_meta))
    elif not os.path.isdir(MODEL_ID):
        try:
            meta = json.load(open(hf_hub_download(MODEL_ID, "thresholds.json", token=HF_TOKEN)))
        except Exception:
            pass

    if not meta:
        return DEFAULT_LABELS, DEFAULT_THRESHOLDS

    labels = meta.get("labels", DEFAULT_LABELS)
    thresholds = {k: max(float(v), 0.45) for k, v in meta.get("thresholds", {}).items()}
    for k in labels:
        thresholds.setdefault(k, 0.50)
    return labels, thresholds


tokenizer = _load_tokenizer()
model = AutoModelForSequenceClassification.from_pretrained(
    MODEL_ID, token=HF_TOKEN, dtype=torch.float32
).to(DEVICE).eval()
LABELS, THRESHOLDS = _load_metadata()


def predict_probs(texts: list[str]) -> np.ndarray:
    enc = tokenizer(texts, return_tensors="pt", truncation=True, padding=True, max_length=96).to(DEVICE)
    with torch.no_grad():
        return torch.sigmoid(model(**enc).logits).cpu().numpy()


def _flagged_words(text: str, base_probs: np.ndarray, flagged: list[str]) -> list[str]:
    words = text.split()
    if not flagged or len(words) < 2 or len(words) > 35:
        return []

    variants = [" ".join(words[:i] + words[i + 1 :]) for i in range(len(words))]
    var_probs = predict_probs(variants)
    idxs = [LABELS.index(lbl) for lbl in flagged]

    drops = []
    for i, w in enumerate(words):
        drop = max(float(base_probs[j] - var_probs[i][j]) for j in idxs)
        clean_w = re.sub(r"^[^\w]+|[^\w]+$", "", w)
        if drop >= 0.08 and len(clean_w) > 1:
            drops.append((drop, clean_w))

    drops.sort(reverse=True)
    seen, out = set(), []
    for _, w in drops[:5]:
        if w.lower() not in seen:
            seen.add(w.lower())
            out.append(w)
    return out


def analyze(text: str) -> dict:
    probs = predict_probs([text])[0]
    scores = {lbl: round(float(p), 4) for lbl, p in zip(LABELS, probs)}
    bias_score = round(float(probs.max()), 4)
    flagged = [lbl for lbl, p in zip(LABELS, probs) if p >= THRESHOLDS[lbl]]

    return {
        "text": text,
        "is_biased": len(flagged) > 0,
        "bias_score": bias_score,
        "neutral_score": round(max(0.0, 1.0 - bias_score), 4),
        "scores": scores,
        "flagged_labels": flagged,
        "highlighted_words": _flagged_words(text, probs, flagged),
        "thresholds": THRESHOLDS,
    }
import json
import os
import re
import numpy as np
import torch
from huggingface_hub import hf_hub_download
from transformers import (
    AutoModelForSequenceClassification,
    DebertaV2Tokenizer,
    PreTrainedTokenizerFast,
)

DEFAULT_LABELS = ["gender", "racial", "physical_appearance", "political", "toxic"]
DEFAULT_THRESHOLDS = {
    "gender": 0.60,
    "racial": 0.50,
    "physical_appearance": 0.45,
    "political": 0.45,
    "toxic": 0.50,
}


class BiasDetector:
    def __init__(self, model_id: str, hf_token: str | None = None):
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.tokenizer = self._load_tokenizer(model_id, hf_token)
        self.model = (
            AutoModelForSequenceClassification.from_pretrained(
                model_id, token=hf_token, torch_dtype=torch.float32
            )
            .to(self.device)
            .eval()
        )
        self.labels, self.thresholds = self._load_metadata(model_id, hf_token)

    def _load_tokenizer(self, model_id: str, hf_token: str | None):
        print(f"[BiasDetector] Loading from: {model_id}")
        if os.path.isdir(model_id):
            print("[BiasDetector] Files found:", os.listdir(model_id))

        tok_json = os.path.join(model_id, "tokenizer.json")
        if os.path.isfile(tok_json):
            return PreTrainedTokenizerFast(
                tokenizer_file=tok_json,
                unk_token="[UNK]",
                sep_token="[SEP]",
                pad_token="[PAD]",
                cls_token="[CLS]",
                mask_token="[MASK]",
            )

        spm_path = os.path.join(model_id, "spm.model")
        if os.path.isfile(spm_path):
            return DebertaV2Tokenizer(vocab_file=spm_path)

        try:
            return DebertaV2Tokenizer.from_pretrained(model_id, token=hf_token)
        except Exception:
            return DebertaV2Tokenizer.from_pretrained("microsoft/deberta-v3-base")        # 1. Load tokenizer.json directly (avoids transformers 5.x DeBERTa slow-tokenizer NoneType bug)
        tok_json = os.path.join(model_id, "tokenizer.json")
        if os.path.isfile(tok_json):
            return PreTrainedTokenizerFast(
                tokenizer_file=tok_json,
                unk_token="[UNK]",
                sep_token="[SEP]",
                pad_token="[PAD]",
                cls_token="[CLS]",
                mask_token="[MASK]",
            )

        # 2. If loading from Hugging Face Hub repo, download tokenizer.json directly
        if not os.path.isdir(model_id):
            try:
                dl_tok = hf_hub_download(repo_id=model_id, filename="tokenizer.json", token=hf_token)
                return PreTrainedTokenizerFast(
                    tokenizer_file=dl_tok,
                    unk_token="[UNK]",
                    sep_token="[SEP]",
                    pad_token="[PAD]",
                    cls_token="[CLS]",
                    mask_token="[MASK]",
                )
            except Exception:
                pass

        return AutoTokenizer.from_pretrained(model_id, token=hf_token)

    def _load_metadata(self, model_id: str, hf_token: str | None):
        meta = None
        local_path = os.path.join(model_id, "thresholds.json")
        if os.path.isfile(local_path):
            with open(local_path, "r") as f:
                meta = json.load(f)
        elif not os.path.isdir(model_id):
            try:
                dl = hf_hub_download(repo_id=model_id, filename="thresholds.json", token=hf_token)
                with open(dl, "r") as f:
                    meta = json.load(f)
            except Exception:
                meta = None

        if meta:
            labels = meta.get("labels", DEFAULT_LABELS)
            thresholds = {k: max(float(v), 0.45) for k, v in meta.get("thresholds", {}).items()}
            for k in labels:
                thresholds.setdefault(k, 0.50)
            return labels, thresholds

        return DEFAULT_LABELS, DEFAULT_THRESHOLDS

    def _predict_probs(self, texts: list[str]) -> np.ndarray:
        enc = self.tokenizer(
            texts, return_tensors="pt", truncation=True, padding=True, max_length=96
        ).to(self.device)
        with torch.no_grad():
            logits = self.model(**enc).logits
            return torch.sigmoid(logits).cpu().numpy()

    def _find_flagged_words(
        self, text: str, base_probs: np.ndarray, flagged_labels: list[str]
    ) -> list[str]:
        words = text.split()
        if not flagged_labels or len(words) < 2 or len(words) > 35:
            return []

        variants = [" ".join(words[:i] + words[i + 1 :]) for i in range(len(words))]
        variant_probs = self._predict_probs(variants)
        flagged_idxs = [self.labels.index(lbl) for lbl in flagged_labels]

        drops = []
        for i, w in enumerate(words):
            drop = max(float(base_probs[idx] - variant_probs[i][idx]) for idx in flagged_idxs)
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

    def analyze(self, text: str) -> dict:
        probs = self._predict_probs([text])[0]
        scores = {lbl: round(float(p), 4) for lbl, p in zip(self.labels, probs)}
        bias_score = round(float(probs.max()), 4)
        neutral_score = round(max(0.0, 1.0 - bias_score), 4)
        flagged_labels = [lbl for lbl, p in zip(self.labels, probs) if p >= self.thresholds[lbl]]
        highlighted_words = self._find_flagged_words(text, probs, flagged_labels)

        return {
            "text": text,
            "is_biased": len(flagged_labels) > 0,
            "bias_score": bias_score,
            "neutral_score": neutral_score,
            "scores": scores,
            "flagged_labels": flagged_labels,
            "highlighted_words": highlighted_words,
            "thresholds": self.thresholds,
        }
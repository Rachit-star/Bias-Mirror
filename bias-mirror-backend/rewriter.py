import json
import os
import re
from openai import OpenAI


class BiasRewriter:
    def __init__(self):
        groq_key = os.getenv("GROQ_API_KEY", "").strip()
        nim_key = os.getenv("NVIDIA_API_KEY", "").strip()

        if groq_key:
            self.client = OpenAI(api_key=groq_key, base_url="https://api.groq.com/openai/v1", timeout=25)
            self.model = "llama-3.3-70b-versatile"
        elif nim_key:
            self.client = OpenAI(api_key=nim_key, base_url="https://integrate.api.nvidia.com/v1", timeout=30)
            self.model = "nvidia/nemotron-3.5-super-vl-120b-a12b"
        else:
            self.client = None
            self.model = None

    def rewrite(self, text: str, scores: dict) -> dict:
        if not self.client:
            raise RuntimeError("Set GROQ_API_KEY or NVIDIA_API_KEY in .env / Space secrets.")

        detected = [f"{k}: {int(v * 100)}%" for k, v in scores.items() if v >= 0.40]
        if not detected:
            return {
                "actually_neutral": True,
                "explanation": "This sentence already looks neutral and constructive.",
                "rewrites": {"casual": text, "professional": text},
            }

        prompt = f"""You are Bias Mirror, an objective, non-preachy writing assistant.
Input text: "{text}"
Classifier flags: {", ".join(detected)}

Return ONLY valid JSON:
{{
  "actually_neutral": false,
  "explanation": "1 short objective sentence explaining why the phrasing may read as biased or hostile (never lecture or scold).",
  "rewrites": {{
    "casual": "keeps the user's honest intent/opinion in natural casual tone, without slurs or demographic bias",
    "professional": "workplace-safe version expressing the core concern constructively"
  }}
}}

If the input is actually a harmless factual or merit-based statement that the classifier falsely flagged (e.g. 'lacks Python skills' or 'my Indian coworker brought lunch'), set "actually_neutral": true and return the original text unchanged."""

        resp = self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": "Output strictly valid JSON. No extra text."},
                {"role": "user", "content": prompt},
            ],
            temperature=0.3,
            max_tokens=512,
        )
        raw = resp.choices[0].message.content or ""
        cleaned = re.sub(r"<think>.*?</think>", "", raw, flags=re.DOTALL | re.IGNORECASE)
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned.strip(), flags=re.IGNORECASE | re.MULTILINE)
        match = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
        if not match:
            raise ValueError("Model returned invalid JSON")
        return json.loads(match.group(0))
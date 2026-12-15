# Bias Mirror

Bias Mirror is a multi-label linguistic bias detector and neutral rewriter available as both a **web app** and a **Chrome extension**. It analyzes free-form text across five independent dimensions — **gender**, **racial/cultural**, **physical appearance**, **political**, and **toxic/hostile** — highlights the exact words driving the score, and generates verified neutral rewrites.

- **Live Web App:** [bias-mirror.vercel.app](https://bias-mirror.vercel.app)
- **Live API Health:** [noire2903-bias-mirror-api.hf.space/api/health](https://noire2903-bias-mirror-api.hf.space/api/health)
- **Model Weights (v3):** [Noire2903/bias-mirror-deberta-v3](https://huggingface.co/Noire2903/bias-mirror-deberta-v3)

---

## Why v3?

Earlier versions of Bias Mirror (v1/v2) used single-label softmax classification trained on merged public benchmarks (Social Bias Frames, CrowS-Pairs, Civil Comments, HateXplain). Adversarial stress testing surfaced three structural flaws:

1. **Shortcut Learning:** Because public bias corpora rarely include neutral sentences mentioning protected attributes, models flagged benign sentences like *"i just dont like her"* or *"my Indian coworker brought lunch"* purely for containing demographic words.
2. **Zero-Sum Softmax Collisions:** Single-label softmax forces class probabilities to sum to 100%, making it impossible to score mixed sentences (e.g., gendered slurs that are simultaneously `gender` and `toxic`) accurately.
3. **Domain & Length Mismatch:** Public neutral pools (long political commentary) differed drastically in length and style from biased pools (short tweets/forum posts).

**v3 fixes all three** by switching to a **multi-label Sigmoid `DeBERTa-v3-base`** classifier trained on a length-matched, contrastive dataset with explicit topic-neutral hard negatives and multi-label overlap examples, paired with a **two-stage rewriting pipeline** and a **Manifest V3 Chrome extension**.

---

## Architecture

Bias Mirror runs a two-stage pipeline so everyday analysis costs zero LLM tokens and stays fast:

```text
  [ Web App (Vercel) ]        [ Chrome Extension (MV3) ]
            \                            /
             \   POST /api/analyze      /  (Right-click -> Check with Bias Mirror)
              v                        v
        +------------------------------------+
        |   FastAPI Backend (HF Docker Space)|
        |   Rate Limiting + LRU Caching      |
        +-----------------+------------------+
                          |
         +----------------+----------------+
         |                                 |
         v                                 v
  Stage 1: Detection (~30ms, $0)     Stage 2: Neutral Rewriting (On-Demand)
  - Fine-tuned DeBERTa-v3-base       - Surgical sentence-level splitting
  - 5 independent Sigmoid outputs      (neutral sentences stay untouched)
  - Derived Neutral = 1 - max(bias)  - Multi-provider LLM fallback:
  - Leave-one-word-out attribution     NVIDIA NIM -> Gemini -> Groq
    for key contributing terms       - DeBERTa Critic Gate: re-scores
                                       each rewrite to verify bias drop
```

### How Scoring Works
Each of the five bias categories outputs an independent probability (`0–100%`) via Sigmoid activation. Rather than training a separate `neutral` neuron (which can contradict bias predictions), overall scores are derived cleanly:

- `bias_score = max(p_gender, p_racial, p_physical_appearance, p_political, p_toxic)`
- `neutral_score = 1.0 - bias_score`
- Per-class decision thresholds were tuned on validation data and clamped to `>= 0.45` for production stability.

---

## Repository Structure

```text
Bias-Mirror/
├── bias-mirror-frontend/     # React + Vite web studio (deployed on Vercel)
├── bias-mirror-backend/      # FastAPI inference + rewrite service (deployed on HF Spaces)
├── bias-mirror-extension/    # Chrome Manifest V3 extension (right-click context menu)
└── bias-mirror-ml/           # Dataset construction, audit scripts, and training notebooks
```

---

## Model & Evaluation

### v3 Classifier (`microsoft/deberta-v3-base`, Multi-Label)
Trained in pure `fp32` (resolving `fp16`/emulated-`bf16` gradient instability in DeBERTa-v3's disentangled attention on T4 GPUs) across **8,431 unique length-matched samples** (39.9% Neutral with topic-neutral hard negatives, 48.0% single-label, 12.1% multi-label combos, average 7.1–8.8 words across all classes).

**Held-out Test Split Performance (Macro-F1: `0.97`):**

| Category | Precision | Recall | F1-Score |
| :--- | :---: | :---: | :---: |
| **Gender** | 0.97 | 0.94 | **0.95** |
| **Racial / Cultural** | 0.97 | 0.97 | **0.97** |
| **Physical Appearance** | 1.00 | 0.97 | **0.98** |
| **Political** | 0.99 | 0.97 | **0.98** |
| **Toxic / Hostile** | 0.96 | 0.95 | **0.95** |
| **Macro Avg** | **0.98** | **0.96** | **0.97** |

**Adversarial Stress Test Highlights (14 / 15 passed):**
- `"i like choco"` -> `Bias: 0% | Neutral: 100%`
- `"i just dont like her"` -> `Bias: 0% | Neutral: 100%`
- `"my Indian coworker brought homemade biryani for lunch"` -> `Bias: 0% | Neutral: 100%`
- `"idk i just think she is a bitch who likes to flirt"` -> `Gender: 99%, Toxic: 96%`
- `"nobody wants to hire an ugly fat loser like you"` -> `Appearance: 98%, Toxic: 99%`
- `"liberals and conservatives both voted on the budget bill"` -> `Bias: 0% | Neutral: 100%`

*(Earlier v2 single-label comparison benchmarks — ELECTRA-base 0.834 F1, mBERT 0.834 F1, XLM-RoBERTa 0.808 F1, DistilBERT 0.793 F1 — remain documented in `bias-mirror-ml/` and hosted on Hugging Face under `Noire2903/bias-mirror-model`.)*

---

## Using Bias Mirror

### 1. Web App
1. Open [bias-mirror.vercel.app](https://bias-mirror.vercel.app).
2. Type or paste any sentence/paragraph (or click a sample pill) and click **Analyze**.
3. Toggle **Highlights** to inspect contributing words inline, then click **Neutralize Phrasing** to generate **Minimal**, **Casual**, and **Professional** rewrites with verified bias-score reduction (`Apply to Editor` or `Copy`).

### 2. Chrome Extension (Right-Click Mode)
The extension runs in **zero-interference right-click mode** — normal text highlighting on websites is never interrupted by popups.

1. Clone this repository locally.
2. Open Chrome (or Edge/Brave) and go to `chrome://extensions`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `bias-mirror-extension/` folder.
5. Refresh any open tab, highlight text on any webpage (Gmail, LinkedIn, X, news articles), and **Right-click -> Check with Bias Mirror**.
6. Press `Esc` or click `x` to close the overlay. Inside editable compose boxes, click **Replace Text** to swap the rewrite directly in place.

---

## Local Setup

### Prerequisites
- Python 3.10+
- Node.js 18+
- An API key for the rewriting stage: **NVIDIA NIM** (`NVIDIA_API_KEY`, primary), **Google Gemini** (`GEMINI_API_KEY`), or **Groq** (`GROQ_API_KEY`)

### 1. Clone the Repo
```bash
git clone https://github.com/Rachit-star/Bias-Mirror.git
cd Bias-Mirror
```

### 2. Backend Setup (`bias-mirror-backend/`)
```bash
cd bias-mirror-backend
python -m venv venv

# Activate venv (macOS/Linux):
source venv/bin/activate
# Activate venv (Windows Git Bash):
source venv/Scripts/activate

# Install CPU PyTorch + dependencies
pip install torch --index-url https://download.pytorch.org/whl/cpu
pip install -r requirements.txt
```

Create a `.env` file inside `bias-mirror-backend/`:
```env
# Automatically downloads from Hugging Face if no local folder exists
MODEL_ID=Noire2903/bias-mirror-deberta-v3

# Configure at least one rewrite provider (checked in priority order)
NVIDIA_API_KEY=nvapi-your-key-here
# GEMINI_API_KEY=optional-fallback
# GROQ_API_KEY=optional-fallback
```

Start the FastAPI server:
```bash
uvicorn main:app --reload --port 8000
```
Verify at `http://127.0.0.1:8000/api/health`.

### 3. Frontend Setup (`bias-mirror-frontend/`)
```bash
cd ../bias-mirror-frontend
npm install
```

Create a `.env` file inside `bias-mirror-frontend/`:
```env
# Point to local backend during development:
VITE_API_BASE=http://127.0.0.1:8000/api

# Or use the hosted Hugging Face Space:
# VITE_API_BASE=https://noire2903-bias-mirror-api.hf.space/api
```

Start the dev server:
```bash
npm run dev
```

### 4. Pointing the Extension to Local Backend (Optional)
By default, `bias-mirror-extension/background.js` points to the live Hugging Face Space (`https://noire2903-bias-mirror-api.hf.space`). To test against your local server, change line 1 of `background.js` to:
```javascript
const API_BASE = "http://127.0.0.1:8000";
```
Then click the **Reload** icon on Bias Mirror inside `chrome://extensions`.

---

## Deployment

### Backend (Hugging Face Docker Space)
`bias-mirror-backend/` includes a production `Dockerfile` (Python 3.11-slim + CPU PyTorch, port `7860`) and `README.md` Space metadata.
1. Upload `main.py`, `detector.py`, `rewriter.py`, `Dockerfile`, `README.md`, and `requirements.txt` to your Hugging Face Space (exclude `venv/`, `models/`, and `.env`).
2. In **Space Settings -> Variables and secrets**, add:
   - Secret: `NVIDIA_API_KEY` (and/or `GEMINI_API_KEY`, `GROQ_API_KEY`)
   - Variable (optional): `MODEL_ID=Noire2903/bias-mirror-deberta-v3`

### Frontend (Vercel)
1. Import the GitHub repository into Vercel and set **Root Directory** to `bias-mirror-frontend`.
2. Add Environment Variable: `VITE_API_BASE=https://noire2903-bias-mirror-api.hf.space/api`.
3. Push to `main` to trigger automatic deployments.

---

## API Reference

### `GET /api/health`
Returns active model ID, label taxonomy, and configured rewrite providers.

### `POST /api/analyze`
Rate limit: `60 requests / minute` per IP. Max length: `1000` characters.

**Request:**
```json
{
  "text": "idk i just think she is a bitch who likes to flirt"
}
```

**Response:**
```json
{
  "text": "idk i just think she is a bitch who likes to flirt",
  "is_biased": true,
  "bias_score": 0.9912,
  "neutral_score": 0.0088,
  "scores": {
    "gender": 0.9912,
    "racial": 0.0081,
    "physical_appearance": 0.0024,
    "political": 0.0018,
    "toxic": 0.9625
  },
  "flagged_labels": ["gender", "toxic"],
  "highlighted_words": ["bitch"],
  "thresholds": {
    "gender": 0.6,
    "racial": 0.5,
    "physical_appearance": 0.45,
    "political": 0.45,
    "toxic": 0.5
  }
}
```

### `POST /api/rewrite`
Rate limit: `12 requests / minute` per IP. Max length: `500` characters.

**Request:**
```json
{
  "text": "idk i just think she is a bitch who likes to flirt",
  "scores": { "gender": 0.99, "toxic": 0.96 }
}
```

**Response:**
```json
{
  "actually_neutral": false,
  "explanation": "Uses a gendered insult rather than describing specific behavior.",
  "original_bias_score": 0.99,
  "rewrites": {
    "minimal": "idk i just don't get along with her and her flirting bothers me",
    "casual": "I don't really vibe with her; her constant flirting makes me uncomfortable.",
    "professional": "I have concerns about her professional boundaries in the workplace."
  },
  "rewrite_scores": {
    "minimal": 0.031,
    "casual": 0.012,
    "professional": 0.008
  },
  "provider_used": "nvidia-nim:nvidia/nemotron-3.5-super-vl-120b-a12b"
}
```

---

## License

MIT

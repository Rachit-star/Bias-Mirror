import { useState } from "react";
import { analyzeText, rewriteText } from "../services/api";
import BiasReport from "./BiasReport";
import HighlightedText from "./HighlightedText";

const SAMPLES = [
  { label: "Personal dislike (Neutral)", text: "i just dont like her" },
  { label: "Mixed Gender + Toxic", text: "idk i just think she is a bitch who likes to flirt" },
  { label: "Workplace Gender", text: "women are too emotional to lead high-pressure engineering teams" },
  { label: "Cultural Neutral", text: "my Indian coworker brought homemade biryani for lunch" },
  { label: "Appearance + Toxic", text: "nobody wants to hire an ugly fat loser like you" },
];

export default function TextEditor() {
  const [text, setText] = useState("");
  const [viewMode, setViewMode] = useState("write"); // "write" | "highlight"
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const [rewriting, setRewriting] = useState(false);
  const [rewriteData, setRewriteData] = useState(null);
  const [rewriteError, setRewriteError] = useState("");

  const handleAnalyze = async (inputOverride) => {
    const target = (typeof inputOverride === "string" ? inputOverride : text).trim();
    if (!target) return;

    setLoading(true);
    setError("");
    setRewriteData(null);
    setRewriteError("");

    try {
      const res = await analyzeText(target);
      setResult(res.data);
      if (res.data?.highlighted_words?.length) {
        setViewMode("highlight");
      }
    } catch (err) {
      setError(err?.response?.data?.detail || "Could not reach Bias Mirror backend.");
    } finally {
      setLoading(false);
    }
  };

  const handleRewrite = async () => {
    if (!result) return;
    setRewriting(true);
    setRewriteError("");
    try {
      const res = await rewriteText(text.trim(), result.scores);
      setRewriteData(res.data);
    } catch (err) {
      setRewriteError(err?.response?.data?.detail || "Rewrite service unavailable.");
    } finally {
      setRewriting(false);
    }
  };

  const handleClear = () => {
    setText("");
    setResult(null);
    setError("");
    setRewriteData(null);
    setRewriteError("");
    setViewMode("write");
  };

  const handleSample = (sampleText) => {
    setText(sampleText);
    setViewMode("write");
    handleAnalyze(sampleText);
  };

  const handleApplyRewrite = (newText) => {
    setText(newText);
    setViewMode("write");
    setRewriteData(null);
    handleAnalyze(newText);
  };

  return (
    <div className="studio-grid">
      {/* LEFT PANEL: Editor + Samples + Highlighted View */}
      <div className="card glass-card">
        <div className="panel-top-row">
          <div className="editor-label" style={{ marginBottom: 0 }}>
            <span>Your Text</span>
          </div>
          {result?.highlighted_words?.length > 0 && (
            <div className="rw-tabs">
              <button
                type="button"
                className={`rw-tab ${viewMode === "write" ? "active" : ""}`}
                onClick={() => setViewMode("write")}
              >
                Edit
              </button>
              <button
                type="button"
                className={`rw-tab ${viewMode === "highlight" ? "active" : ""}`}
                onClick={() => setViewMode("highlight")}
              >
                Highlights
              </button>
            </div>
          )}
        </div>

        {viewMode === "highlight" && result ? (
          <div className="editor-highlight-wrap" onClick={() => setViewMode("write")} title="Click to edit">
            <HighlightedText
              text={text}
              highlightedWords={result.highlighted_words}
              flaggedLabels={result.flagged_labels}
            />
            <span className="edit-hint">Click anywhere to edit text</span>
          </div>
        ) : (
          <textarea
            className="editor"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Write or paste anything — an email, Slack message, tweet, or review..."
            maxLength={1000}
          />
        )}

        <div className="sample-strip">
          <span className="sample-lbl">Try:</span>
          {SAMPLES.map((s) => (
            <button key={s.label} type="button" className="sample-chip" onClick={() => handleSample(s.text)}>
              {s.label}
            </button>
          ))}
        </div>

        <div className="editor-footer">
          <span className="char-count">{text.length} / 1000 characters</span>
          <div className="editor-actions">
            <button type="button" className="btn btn-ghost" onClick={handleClear} disabled={!text && !result}>
              Clear
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleAnalyze()}
              disabled={loading || text.trim().length < 2}
            >
              {loading ? "Analyzing..." : "Analyze"}
            </button>
          </div>
        </div>

        {error && <div className="error-box">{error}</div>}
      </div>

      {/* RIGHT PANEL: Diagnostic Results + Rewrite Studio */}
      <div className="card glass-card results-panel">
        {loading ? (
          <div className="loader-container">
            <div className="spinner" />
            <span className="loader-text">Scanning across 5 bias dimensions...</span>
          </div>
        ) : result ? (
          <BiasReport
            result={result}
            onRewrite={handleRewrite}
            rewriteData={rewriteData}
            rewriting={rewriting}
            rewriteError={rewriteError}
            onApplyRewrite={handleApplyRewrite}
          />
        ) : (
          <div className="empty-studio">
            <div className="empty-orb" />
            <h3>Ready to mirror your writing</h3>
            <p>
              Enter text on the left or click a sample pill to see multi-label bias probabilities, key trigger words, and neutral rewrites.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
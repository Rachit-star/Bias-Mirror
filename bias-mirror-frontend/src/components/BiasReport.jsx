import { useState } from "react";
import { motion } from "framer-motion";

const LABEL_ORDER = ["gender", "racial", "physical_appearance", "political", "toxic"];

const LABEL_DISPLAY = {
  gender: "Gender",
  racial: "Racial / Cultural",
  physical_appearance: "Appearance",
  political: "Political",
  toxic: "Toxic / Hostile",
};

const BAR_COLORS = {
  gender: "c-gender",
  racial: "c-racial",
  physical_appearance: "c-appearance",
  political: "c-political",
  toxic: "c-toxic",
};

export default function BiasReport({
  result,
  onRewrite,
  rewriteData,
  rewriting,
  rewriteError,
  onApplyRewrite,
}) {
  const [copiedKey, setCopiedKey] = useState(null);
  const [rwTab, setRwTab] = useState("casual");

  if (!result) return null;

  // Normalize gracefully whether backend returns v3 or v2 JSON
  const rawScores = result.scores || {};
  const scores = {};
  for (const k of LABEL_ORDER) {
    scores[k] = Number(rawScores[k] ?? 0);
  }

  const biasScore =
    typeof result.bias_score === "number"
      ? result.bias_score
      : Math.max(...Object.values(scores), 0);

  const neutralScore =
    typeof result.neutral_score === "number"
      ? result.neutral_score
      : Math.max(0, 1 - biasScore);

  const flaggedLabels =
    result.flagged_labels ||
    LABEL_ORDER.filter((k) => scores[k] >= (result.thresholds?.[k] ?? 0.5));

  const isBiased = typeof result.is_biased === "boolean" ? result.is_biased : flaggedLabels.length > 0;
  const pct = (x) => Math.round(x * 100);

  const handleCopy = (key, txt) => {
    navigator.clipboard.writeText(txt);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  return (
    <div className="report">
      {/* Header Verdict */}
      <div className="report-header">
        <div>
          <div className="section-heading" style={{ marginBottom: 4 }}>
            Mirror Diagnostic
          </div>
          <div className="verdict-row">
            <span className={`verdict-pill ${isBiased ? "biased" : "clean"}`}>
              {isBiased ? `Bias Detected · ${pct(biasScore)}%` : `Neutral · ${pct(neutralScore)}%`}
            </span>
            {flaggedLabels.map((lbl) => (
              <span key={lbl} className={`hl-badge-inline ${lbl}`}>
                {lbl.replace("_", " ")}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* 5 Independent Multi-Label Bars + Neutral */}
      <div className="scores-section">
        {LABEL_ORDER.map((lbl) => {
          const val = pct(scores[lbl]);
          const active = flaggedLabels.includes(lbl);
          return (
            <div key={lbl} className="score-row">
              <span className={`score-row-label ${active ? "active" : ""}`}>
                {LABEL_DISPLAY[lbl]}
              </span>
              <div className="score-bar-track">
                <motion.div
                  className={`score-bar-fill ${BAR_COLORS[lbl]}`}
                  initial={{ width: 0 }}
                  animate={{ width: `${val}%` }}
                  transition={{ duration: 0.45, ease: "easeOut" }}
                />
              </div>
              <span className="score-row-pct">{val}%</span>
            </div>
          );
        })}

        <div className="score-row neutral-row">
          <span className="score-row-label">Neutral</span>
          <div className="score-bar-track">
            <motion.div
              className="score-bar-fill c-neutral"
              initial={{ width: 0 }}
              animate={{ width: `${pct(neutralScore)}%` }}
              transition={{ duration: 0.45, ease: "easeOut" }}
            />
          </div>
          <span className="score-row-pct">{pct(neutralScore)}%</span>
        </div>
      </div>

      {/* Flagged Words Chips */}
      {result.highlighted_words?.length > 0 && (
        <div className="highlights-section">
          <div className="section-heading">Key Contributing Terms</div>
          <div className="word-chips">
            {result.highlighted_words.map((w, i) => (
              <span key={i} className="word-chip">
                {w}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Rewrite Studio */}
      {isBiased && !rewriteData && (
        <button
          type="button"
          className="btn btn-silver-full"
          onClick={onRewrite}
          disabled={rewriting}
        >
          {rewriting ? "Generating Neutral Rewrites..." : "✨ Suggest Neutral Rewrite"}
        </button>
      )}

      {rewriteError && <div className="error-box">{rewriteError}</div>}

      {rewriteData && (
        <motion.div
          className="rewrite-studio"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <div className="rewrite-studio-top">
            <span className="rewrite-label">
              {rewriteData.actually_neutral ? "✓ Looks Neutral on Review" : "✨ Neutral Rewrite Studio"}
            </span>
            {!rewriteData.actually_neutral && (
              <div className="rw-tabs">
                <button
                  type="button"
                  className={`rw-tab ${rwTab === "casual" ? "active" : ""}`}
                  onClick={() => setRwTab("casual")}
                >
                  Casual
                </button>
                <button
                  type="button"
                  className={`rw-tab ${rwTab === "professional" ? "active" : ""}`}
                  onClick={() => setRwTab("professional")}
                >
                  Professional
                </button>
              </div>
            )}
          </div>

          {rewriteData.explanation && (
            <p className="rw-explanation">{rewriteData.explanation}</p>
          )}

          {!rewriteData.actually_neutral && rewriteData.rewrites && (
            <div className="rewrite-block">
              <p className="rw-output">{rewriteData.rewrites[rwTab]}</p>
              <div className="rw-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onApplyRewrite(rewriteData.rewrites[rwTab])}
                >
                  Apply to Editor
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => handleCopy(rwTab, rewriteData.rewrites[rwTab])}
                >
                  {copiedKey === rwTab ? "Copied ✓" : "Copy"}
                </button>
              </div>
            </div>
          )}
        </motion.div>
      )}
    </div>
  );
}
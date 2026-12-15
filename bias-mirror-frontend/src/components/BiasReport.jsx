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

  const currentRewriteText = rewriteData?.rewrites?.[rwTab] || "";
  const currentRwScore = rewriteData?.rewrite_scores?.[rwTab];

  return (
    <div className="report">
      {/* Header Diagnostic */}
      <div className="report-header">
        <div>
          <div className="section-heading" style={{ marginBottom: 6 }}>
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

      {/* 5-Axis Multi-Label Bars + Neutral */}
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

      {/* Flagged Tokens */}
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

      {/* Trigger Neutralize Action */}
      {isBiased && !rewriteData && (
        <button
          type="button"
          className="btn btn-neutralize-full"
          onClick={onRewrite}
          disabled={rewriting}
        >
          {rewriting ? (
            <span className="btn-loading-flex">
              <span className="btn-mini-spinner" />
              Generating revisions...
            </span>
          ) : (
            <>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                <path d="M3 3v5h5" />
                <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                <path d="M16 21h5v-5" />
              </svg>
              Neutralize Phrasing
            </>
          )}
        </button>
      )}

      {rewriteError && <div className="error-box">{rewriteError}</div>}

      {/* Revision Studio Card */}
      {rewriteData && (
        <motion.div
          className="rewrite-studio"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
        >
          <div className="rewrite-studio-top">
            <div className="rw-header-left">
              <span className="rw-dot-status" />
              <span className="rewrite-label">
                {rewriteData.actually_neutral ? "Confirmed Neutral" : "Neutral Revisions"}
              </span>
            </div>

            {!rewriteData.actually_neutral && (
              <div className="rw-tabs">
                {["minimal", "casual", "professional"].map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    className={`rw-tab ${rwTab === tab ? "active" : ""}`}
                    onClick={() => setRwTab(tab)}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            )}
          </div>

          {rewriteData.explanation && (
            <p className="rw-explanation">{rewriteData.explanation}</p>
          )}

          {!rewriteData.actually_neutral && currentRewriteText && (
            <div className="rewrite-block">
              <p className="rw-output">{currentRewriteText}</p>

              <div className="rw-footer">
                <div className="rw-meta-tags">
                  {typeof currentRwScore === "number" && (
                    <span className="rw-score-drop">
                      Bias: {pct(biasScore)}% → {pct(currentRwScore)}%
                    </span>
                  )}
                </div>

                <div className="rw-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onApplyRewrite(currentRewriteText)}
                  >
                    Apply to Editor
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => handleCopy(rwTab, currentRewriteText)}
                  >
                    {copiedKey === rwTab ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </motion.div>
      )}
    </div>
  );
}
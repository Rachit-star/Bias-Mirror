import React from "react";

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export default function HighlightedText({
  text = "",
  highlightedWords = [],
  flaggedLabels = [],
  highlights = [],
}) {
  if (!text) return null;

  // Merge v3 highlighted_words + optional v2 phrase highlights
  const words = highlightedWords.length
    ? highlightedWords
    : highlights.map((h) => h.phrase || h.text).filter(Boolean);

  if (!words.length) {
    return <div className="highlighted-text">{text}</div>;
  }

  const primaryClass = flaggedLabels[0] || "unknown";
  const pattern = new RegExp(`(${words.map(escapeRegExp).join("|")})`, "gi");
  const parts = text.split(pattern);

  return (
    <div className="highlighted-text">
      {parts.map((part, idx) => {
        const isHit = words.some((w) => w.toLowerCase() === part.toLowerCase());
        if (!isHit) return <React.Fragment key={idx}>{part}</React.Fragment>;
        return (
          <mark key={idx} className={`hl ${primaryClass}`} title={`Flagged contributor (${primaryClass.replace("_", " ")})`}>
            {part}
          </mark>
        );
      })}
    </div>
  );
}
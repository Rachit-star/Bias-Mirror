(() => {
  let host = null;
  let shadow = null;
  let activeText = "";
  let activeTarget = null;

  const BAR_COLORS = {
    gender: "#e07a90",
    racial: "#ff9c66",
    physical_appearance: "#b48ead",
    political: "#7aa2c4",
    toxic: "#e06c75",
    neutral: "#5fad9c",
  };

  function esc(str = "") {
    return String(str).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));
  }

  function ensureShadow() {
    if (shadow) return shadow;
    host = document.getElementById("bias-mirror-ext-host");
    if (!host) {
      host = document.createElement("div");
      host.id = "bias-mirror-ext-host";
      host.style.cssText = "position:fixed; top:0; left:0; z-index:2147483647; pointer-events:none;";
      document.documentElement.appendChild(host);
    }
    shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
    return shadow;
  }

  function clearUI() {
    if (shadow) shadow.innerHTML = "";
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") clearUI();
  });

  // Track the right-clicked element so we can replace text if editable
  document.addEventListener("contextmenu", (e) => {
    activeTarget = e.target;
  }, true);

  function renderCard(bodyHtml) {
    const s = ensureShadow();
    s.innerHTML = `
      <style>
        .card {
          pointer-events:auto; position:fixed; top:24px; right:24px; width:348px;
          background:rgba(16,13,13,0.96); color:#ddd5cf; border:1px solid rgba(255,165,120,0.25);
          border-radius:14px; padding:14px; font:13px/1.45 system-ui,sans-serif;
          box-shadow:0 18px 42px rgba(0,0,0,.72); backdrop-filter:blur(18px);
        }
        .hdr { display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; padding-bottom:8px; border-bottom:1px solid rgba(255,195,160,0.1); }
        .title { font-weight:700; color:#faf6f3; font-size:13.5px; }
        .badge { font-size:11px; font-weight:700; padding:2px 9px; border-radius:999px; margin-left:6px; }
        .badge.clean { background:rgba(95,173,156,0.15); color:#5fad9c; border:1px solid rgba(95,173,156,0.35); }
        .badge.biased { background:rgba(224,108,117,0.15); color:#e06c75; border:1px solid rgba(224,108,117,0.35); }
        .close { background:none; border:none; color:#91847e; cursor:pointer; font-size:18px; line-height:1; }
        .close:hover { color:#faf6f3; }
        .bar-row { display:flex; align-items:center; gap:8px; margin:5px 0; font-size:12px; }
        .bar-row.neut { margin-top:8px; padding-top:7px; border-top:1px dashed rgba(255,195,160,0.12); }
        .bar-lbl { width:94px; color:#91847e; text-transform:capitalize; }
        .bar-bg { flex:1; height:6px; background:rgba(255,255,255,0.07); border-radius:999px; overflow:hidden; }
        .bar-fill { height:100%; border-radius:999px; }
        .bar-val { width:34px; text-align:right; color:#faf6f3; font-variant-numeric:tabular-nums; font-weight:600; }
        .chips { display:flex; flex-wrap:wrap; gap:5px; margin:9px 0; }
        .chip { background:rgba(224,108,117,0.14); color:#f4b2b7; border:1px solid rgba(224,108,117,0.3); padding:2px 8px; border-radius:6px; font-size:11px; font-weight:600; }
        .btn {
          width:100%; margin-top:10px; padding:8px 12px; border:none; border-radius:9px;
          background:linear-gradient(135deg, #ffc4aa 0%, #ff8a5c 100%); color:#0d0a09; font-weight:700; cursor:pointer;
        }
        .btn:hover { filter:brightness(1.06); }
        .rw-box { margin-top:9px; padding:9px; background:#0b090a; border:1px solid rgba(255,195,160,0.14); border-radius:9px; }
        .rw-tag { font-size:10px; text-transform:uppercase; color:#ff8a5c; font-weight:700; letter-spacing:0.05em; }
        .rw-txt { margin:4px 0 8px; color:#faf6f3; }
        .rw-act { background:#1e1918; color:#ffb899; border:1px solid rgba(255,138,92,0.35); padding:4px 10px; border-radius:6px; cursor:pointer; font-size:11px; font-weight:600; }
        .rw-act:hover { background:#ff8a5c; color:#0d0a09; }
      </style>
      <div class="card">${bodyHtml}</div>
    `;
    s.getElementById("bm-close")?.addEventListener("click", clearUI);
  }

  function runAnalyze(text) {
    activeText = text;
    renderCard(`<div class="hdr"><span class="title">Bias Mirror</span><button class="close" id="bm-close">×</button></div><div id="bm-status" style="color:#91847e;">Analyzing selection...</div>`);

    chrome.runtime.sendMessage({ type: "ANALYZE", payload: { text } }, (res) => {
      if (!res || !res.ok) {
        renderCard(`<div class="hdr"><span class="title">Bias Mirror</span><button class="close" id="bm-close">×</button></div><div style="color:#e06c75;">Error: ${esc(res?.error || "Backend offline")}</div>`);
        return;
      }
      const d = res.data || {};
      const scores = d.scores || {};
      const pct = (x) => Math.round(Number(x || 0) * 100);

      const rows = Object.entries(scores)
        .map(([k, v]) => `
          <div class="bar-row">
            <span class="bar-lbl">${esc(k.replace("_", " "))}</span>
            <div class="bar-bg"><div class="bar-fill" style="width:${pct(v)}%;background:${BAR_COLORS[k] || "#ff8a5c"}"></div></div>
            <span class="bar-val">${pct(v)}%</span>
          </div>`)
        .join("");

      const neutralVal = d.neutral_score !== undefined ? d.neutral_score : Math.max(0, 1 - (d.bias_score || 0));
      const neutralRow = `
        <div class="bar-row neut">
          <span class="bar-lbl">Neutral</span>
          <div class="bar-bg"><div class="bar-fill" style="width:${pct(neutralVal)}%;background:${BAR_COLORS.neutral}"></div></div>
          <span class="bar-val">${pct(neutralVal)}%</span>
        </div>`;

      const chips = d.highlighted_words?.length
        ? `<div class="chips">${d.highlighted_words.map((w) => `<span class="chip">${esc(w)}</span>`).join("")}</div>`
        : "";

      const verdictBadge = d.is_biased
        ? `<span class="badge biased">Bias ${pct(d.bias_score)}%</span>`
        : `<span class="badge clean">Neutral ${pct(neutralVal)}%</span>`;

      const rwBtn = d.is_biased
        ? `<button class="btn" id="bm-rewrite">Neutralize Phrasing</button><div id="bm-rw-area"></div>`
        : `<div style="margin-top:9px;color:#5fad9c;font-size:12px;">Neutral — no rewrite needed.</div>`;

      renderCard(`
        <div class="hdr">
          <span class="title">Bias Mirror ${verdictBadge}</span>
          <button class="close" id="bm-close">×</button>
        </div>
        ${rows}
        ${neutralRow}
        ${chips}
        ${rwBtn}
      `);

      shadow?.getElementById("bm-rewrite")?.addEventListener("click", () => runRewrite(scores));
    });
  }

  function applyReplacement(newText) {
    if (activeTarget && (activeTarget.tagName === "TEXTAREA" || activeTarget.tagName === "INPUT")) {
      const start = activeTarget.selectionStart ?? 0;
      const end = activeTarget.selectionEnd ?? 0;
      activeTarget.focus();
      activeTarget.setRangeText(newText, start, end, "end");
      activeTarget.dispatchEvent(new Event("input", { bubbles: true }));
      clearUI();
      return true;
    }
    const editable = activeTarget?.closest('[contenteditable="true"]');
    if (editable) {
      editable.focus();
      document.execCommand("insertText", false, newText);
      clearUI();
      return true;
    }
    navigator.clipboard.writeText(newText);
    return false;
  }

  function runRewrite(scores) {
    const area = shadow?.getElementById("bm-rw-area");
    const btn = shadow?.getElementById("bm-rewrite");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Neutralizing...";
    }

    chrome.runtime.sendMessage({ type: "REWRITE", payload: { text: activeText, scores } }, (res) => {
      btn?.remove();
      if (!area) return;
      if (!res || !res.ok) {
        area.innerHTML = `<div style="margin-top:8px;color:#e06c75;">Rewrite failed: ${esc(res?.error)}</div>`;
        return;
      }
      const d = res.data || {};
      if (d.actually_neutral) {
        area.innerHTML = `<div style="margin-top:9px;color:#5fad9c;font-size:12px;">Looks neutral on review: ${esc(d.explanation || "")}</div>`;
        return;
      }

      const rw = d.rewrites || {};
      const isEditable = activeTarget && (activeTarget.tagName === "TEXTAREA" || activeTarget.tagName === "INPUT" || activeTarget.closest('[contenteditable="true"]'));
      const actionLabel = isEditable ? "Replace Text" : "Copy";

      area.innerHTML = `
        <div style="margin-top:8px;font-size:12px;color:#91847e;">${esc(d.explanation || "")}</div>
        ${rw.minimal ? `
        <div class="rw-box">
          <div class="rw-tag">Minimal</div>
          <div class="rw-txt">${esc(rw.minimal)}</div>
          <button class="rw-act" data-rw="minimal">${actionLabel}</button>
        </div>` : ""}
        <div class="rw-box">
          <div class="rw-tag">Casual</div>
          <div class="rw-txt">${esc(rw.casual || rw.minimal || activeText)}</div>
          <button class="rw-act" data-rw="casual">${actionLabel}</button>
        </div>
        <div class="rw-box">
          <div class="rw-tag">Professional</div>
          <div class="rw-txt">${esc(rw.professional || rw.casual || activeText)}</div>
          <button class="rw-act" data-rw="professional">${actionLabel}</button>
        </div>
      `;
      area.querySelectorAll(".rw-act").forEach((b) => {
        b.addEventListener("click", () => {
          const val = rw[b.dataset.rw] || "";
          const replaced = applyReplacement(val);
          if (!replaced) b.textContent = "Copied";
        });
      });
    });
  }

  // Listen for right-click context menu
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "CONTEXT_CHECK" && msg.text) {
      runAnalyze(msg.text);
    }
  });
})();
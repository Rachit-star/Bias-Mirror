(() => {
  let host = null;
  let shadow = null;
  let lastSelection = { text: "", rect: null, editableEl: null, start: 0, end: 0, range: null };

  const BAR_COLORS = {
    gender: "#e07a90",
    racial: "#ff9c66",
    physical_appearance: "#b48ead",
    political: "#7aa2c4",
    toxic: "#e06c75",
    neutral: "#5fad9c",
  };

  // Checks if the extension was reloaded in chrome://extensions
  function isExtensionAlive() {
    try {
      return Boolean(typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id);
    } catch (_) {
      return false;
    }
  }

  function esc(str = "") {
    return String(str).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));
  }

  function getSettings(defaults, callback) {
    if (!isExtensionAlive()) {
      callback(defaults);
      return;
    }
    try {
      if (chrome?.storage?.local) {
        chrome.storage.local.get(defaults, (res) => {
          if (chrome.runtime?.lastError) callback(defaults);
          else callback(res || defaults);
        });
        return;
      }
    } catch (_) {}
    callback(defaults);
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

  function getSelectedPayload() {
    const active = document.activeElement;
    if (active && (active.tagName === "TEXTAREA" || (active.tagName === "INPUT" && /text|search|url|email/i.test(active.type)))) {
      const start = active.selectionStart ?? 0;
      const end = active.selectionEnd ?? 0;
      const txt = (active.value || "").slice(start, end).trim();
      if (txt.length >= 3 && txt.length <= 1000) {
        const r = active.getBoundingClientRect();
        return { text: txt, rect: { left: r.left + 16, bottom: r.top + 36 }, editableEl: active, start, end, range: null };
      }
    }
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const txt = sel.toString().trim();
    if (txt.length < 3 || txt.length > 1000) return null;
    const range = sel.getRangeAt(0).cloneRange();
    const rect = range.getBoundingClientRect();
    const container = range.commonAncestorContainer;
    const el = container.nodeType === 3 ? container.parentElement : container;
    const editableEl = el?.closest('[contenteditable="true"]') || null;
    return { text: txt, rect, editableEl, start: 0, end: 0, range };
  }

  function renderPill(rect) {
    const s = ensureShadow();
    const top = Math.min(window.innerHeight - 48, Math.max(8, (rect?.bottom || 40) + 8));
    const left = Math.min(window.innerWidth - 150, Math.max(8, rect?.left || 24));
    s.innerHTML = `
      <style>
        .pill {
          pointer-events:auto; position:fixed; top:${top}px; left:${left}px;
          background:#120f0f; color:#faf6f3; border:1px solid rgba(255,138,92,0.45);
          padding:6px 13px; border-radius:999px; font:600 12px/1.2 system-ui,sans-serif;
          box-shadow:0 8px 24px rgba(0,0,0,.6); cursor:pointer; display:flex; align-items:center; gap:7px;
        }
        .pill:hover { background:#1d1716; border-color:#ff8a5c; }
        .dot { width:7px; height:7px; border-radius:50%; background:#ff8a5c; }
      </style>
      <button class="pill" id="bm-check"><span class="dot"></span>Check Bias</button>
    `;
    s.getElementById("bm-check")?.addEventListener("click", (e) => {
      e.stopPropagation();
      runAnalyze();
    });
  }

  function renderCard(bodyHtml) {
    const s = ensureShadow();
    const rect = lastSelection?.rect || { left: 24, bottom: 24 };
    const top = Math.min(window.innerHeight - 400, Math.max(12, (rect?.bottom || 24) + 10));
    const left = Math.min(window.innerWidth - 368, Math.max(12, rect?.left || 24));
    s.innerHTML = `
      <style>
        .card {
          pointer-events:auto; position:fixed; top:${top}px; left:${left}px; width:348px;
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

  function runAnalyze() {
    if (!isExtensionAlive()) {
      renderCard(`<div class="hdr"><span class="title">Bias Mirror</span><button class="close" id="bm-close">×</button></div><div style="color:#e06c75;">Extension was reloaded. Please refresh this tab.</div>`);
      return;
    }

    renderCard(`<div class="hdr"><span class="title">Bias Mirror</span><button class="close" id="bm-close">×</button></div><div id="bm-status" style="color:#91847e;">Analyzing text...</div>`);
    const targetText = lastSelection?.text || "";

    chrome.runtime.sendMessage({ type: "ANALYZE", payload: { text: targetText } }, (res) => {
      if (chrome.runtime?.lastError || !res || !res.ok) {
        renderCard(`<div class="hdr"><span class="title">Bias Mirror</span><button class="close" id="bm-close">×</button></div><div style="color:#e06c75;">Error: ${esc(res?.error || chrome.runtime?.lastError?.message || "Backend offline")}</div>`);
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
    const { editableEl, start, end, range } = lastSelection || {};
    if (editableEl && (editableEl.tagName === "TEXTAREA" || editableEl.tagName === "INPUT")) {
      editableEl.focus();
      editableEl.setRangeText(newText, start, end, "end");
      editableEl.dispatchEvent(new Event("input", { bubbles: true }));
      clearUI();
      return true;
    }
    if (editableEl && range) {
      editableEl.focus();
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand("insertText", false, newText);
      clearUI();
      return true;
    }
    navigator.clipboard.writeText(newText);
    return false;
  }

  function runRewrite(scores) {
    if (!isExtensionAlive()) return;
    const area = shadow?.getElementById("bm-rw-area");
    const btn = shadow?.getElementById("bm-rewrite");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Neutralizing...";
    }

    const targetText = lastSelection?.text || "";
    chrome.runtime.sendMessage({ type: "REWRITE", payload: { text: targetText, scores } }, (res) => {
      btn?.remove();
      if (!area) return;
      if (chrome.runtime?.lastError || !res || !res.ok) {
        area.innerHTML = `<div style="margin-top:8px;color:#e06c75;">Rewrite failed: ${esc(res?.error || chrome.runtime?.lastError?.message)}</div>`;
        return;
      }
      const d = res.data || {};
      if (d.actually_neutral) {
        area.innerHTML = `<div style="margin-top:9px;color:#5fad9c;font-size:12px;">Looks neutral on review: ${esc(d.explanation || "")}</div>`;
        return;
      }

      const rw = d.rewrites || {};
      const actionLabel = lastSelection?.editableEl ? "Replace Text" : "Copy";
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
          <div class="rw-txt">${esc(rw.casual || rw.minimal || targetText)}</div>
          <button class="rw-act" data-rw="casual">${actionLabel}</button>
        </div>
        <div class="rw-box">
          <div class="rw-tag">Professional</div>
          <div class="rw-txt">${esc(rw.professional || rw.casual || targetText)}</div>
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

  chrome.runtime?.onMessage?.addListener((msg) => {
    if (msg.type === "CONTEXT_CHECK" && msg.text) {
      getSettings({ enabled: true }, (cfg) => {
        if (!cfg.enabled) return;
        const payload = getSelectedPayload();
        lastSelection = payload || { text: msg.text, rect: { left: 40, bottom: 60 }, editableEl: null, start: 0, end: 0, range: null };
        runAnalyze();
      });
    }
  });

  document.addEventListener("mouseup", (e) => {
    if (!isExtensionAlive()) return; // Quietly exit if extension was reloaded
    if (host && e.composedPath().includes(host)) return;
    getSettings({ enabled: true, floatingPill: false }, (cfg) => {
      if (!cfg.enabled || !cfg.floatingPill) {
        clearUI();
        return;
      }
      setTimeout(() => {
        const payload = getSelectedPayload();
        if (payload) {
          lastSelection = payload;
          renderPill(payload.rect);
        } else {
          clearUI();
        }
      }, 20);
    });
  });
})();
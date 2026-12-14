(() => {
  let host = null;
  let shadow = null;
  let lastSelection = { text: "", rect: null, editableEl: null, start: 0, end: 0, range: null };

  function ensureShadow() {
    if (host) return;
    host = document.createElement("div");
    host.id = "bias-mirror-ext-host";
    host.style.cssText = "position:fixed; top:0; left:0; z-index:2147483647; pointer-events:none;";
    document.documentElement.appendChild(host);
    shadow = host.attachShadow({ mode: "open" });
  }

  function clearUI() {
    if (shadow) shadow.innerHTML = "";
  }

  function getSelectedPayload() {
    const active = document.activeElement;
    if (active && (active.tagName === "TEXTAREA" || (active.tagName === "INPUT" && /text|search|url|email/i.test(active.type)))) {
      const start = active.selectionStart ?? 0;
      const end = active.selectionEnd ?? 0;
      const txt = active.value.slice(start, end).trim();
      if (txt.length >= 4 && txt.length <= 1000) {
        const r = active.getBoundingClientRect();
        return { text: txt, rect: { left: r.left + 16, bottom: r.top + 36 }, editableEl: active, start, end, range: null };
      }
    }
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const txt = sel.toString().trim();
    if (txt.length < 4 || txt.length > 1000) return null;
    const range = sel.getRangeAt(0).cloneRange();
    const rect = range.getBoundingClientRect();
    const container = range.commonAncestorContainer;
    const el = container.nodeType === 3 ? container.parentElement : container;
    const editableEl = el?.closest('[contenteditable="true"]') || null;
    return { text: txt, rect, editableEl, start: 0, end: 0, range };
  }

  function renderPill(rect) {
    ensureShadow();
    const top = Math.min(window.innerHeight - 48, Math.max(8, rect.bottom + 8));
    const left = Math.min(window.innerWidth - 170, Math.max(8, rect.left));
    shadow.innerHTML = `
      <style>
        .pill {
          pointer-events:auto; position:fixed; top:${top}px; left:${left}px;
          background:#101014; color:#e4e1f0; border:1px solid rgba(210,206,228,0.28);
          padding:6px 13px; border-radius:999px; font:600 12px/1.2 system-ui,sans-serif;
          box-shadow:0 8px 24px rgba(0,0,0,.55); cursor:pointer; display:flex; align-items:center; gap:7px;
        }
        .pill:hover { background:#1c1b22; border-color:#a6a3b8; }
      </style>
      <button class="pill" id="bm-check">Check Bias</button>
    `;
    shadow.getElementById("bm-check").addEventListener("click", (e) => {
      e.stopPropagation();
      runAnalyze();
    });
  }

  function renderCard(bodyHtml) {
    ensureShadow();
    const rect = lastSelection.rect || { left: 24, bottom: 24 };
    const top = Math.min(window.innerHeight - 380, Math.max(12, rect.bottom + 10));
    const left = Math.min(window.innerWidth - 365, Math.max(12, rect.left));
    shadow.innerHTML = `
      <style>
        .card {
          pointer-events:auto; position:fixed; top:${top}px; left:${left}px; width:345px;
          background:rgba(16,16,20,0.96); color:#d6d3df; border:1px solid rgba(210,206,228,0.18);
          border-radius:14px; padding:14px; font:13px/1.45 system-ui,sans-serif;
          box-shadow:0 16px 40px rgba(0,0,0,.68); backdrop-filter:blur(16px);
        }
        .hdr { display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; }
        .title { font-weight:700; color:#f5f4f8; font-size:13.5px; }
        .close { background:none; border:none; color:#8a8698; cursor:pointer; font-size:17px; }
        .bar-row { display:flex; align-items:center; gap:8px; margin:5px 0; font-size:12px; }
        .bar-lbl { width:92px; color:#8a8698; text-transform:capitalize; }
        .bar-bg { flex:1; height:6px; background:rgba(255,255,255,0.08); border-radius:999px; overflow:hidden; }
        .bar-fill { height:100%; background:#a6a3b8; border-radius:999px; }
        .bar-val { width:34px; text-align:right; color:#f5f4f8; font-variant-numeric:tabular-nums; }
        .chips { display:flex; flex-wrap:wrap; gap:5px; margin:9px 0; }
        .chip { background:rgba(224,108,117,0.15); color:#f4b2b7; border:1px solid rgba(224,108,117,0.3); padding:2px 8px; border-radius:6px; font-size:11px; }
        .btn {
          width:100%; margin-top:10px; padding:8px 12px; border:none; border-radius:9px;
          background:#e4e1f0; color:#09090b; font-weight:700; cursor:pointer;
        }
        .btn:hover { filter:brightness(1.06); }
        .rw-box { margin-top:9px; padding:9px; background:#0b0b0e; border:1px solid rgba(210,206,228,0.14); border-radius:9px; }
        .rw-tag { font-size:10px; text-transform:uppercase; color:#5fad9c; font-weight:700; letter-spacing:0.04em; }
        .rw-txt { margin:4px 0 8px; color:#f5f4f8; }
        .rw-act { background:#1d1c24; color:#e4e1f0; border:1px solid rgba(210,206,228,0.2); padding:4px 10px; border-radius:6px; cursor:pointer; font-size:11px; }
      </style>
      <div class="card">${bodyHtml}</div>
    `;
    const closeBtn = shadow.getElementById("bm-close");
    if (closeBtn) closeBtn.addEventListener("click", clearUI);
  }

  function runAnalyze() {
    renderCard(`<div class="hdr"><span class="title">Bias Mirror</span><button class="close" id="bm-close">×</button></div><div>Analyzing...</div>`);
    chrome.runtime.sendMessage({ type: "ANALYZE", payload: { text: lastSelection.text } }, (res) => {
      if (!res || !res.ok) {
        renderCard(`<div class="hdr"><span class="title">Bias Mirror</span><button class="close" id="bm-close">×</button></div><div>Error: ${res?.error || "Backend offline"}</div>`);
        return;
      }
      const d = res.data;
      const pct = (x) => Math.round(x * 100);
      const rows = Object.entries(d.scores)
        .map(([k, v]) => `
          <div class="bar-row">
            <span class="bar-lbl">${k.replace("_", " ")}</span>
            <div class="bar-bg"><div class="bar-fill" style="width:${pct(v)}%"></div></div>
            <span class="bar-val">${pct(v)}%</span>
          </div>`)
        .join("");

      const chips = d.highlighted_words?.length
        ? `<div class="chips">${d.highlighted_words.map((w) => `<span class="chip">${w}</span>`).join("")}</div>`
        : "";

      const rwBtn = d.is_biased
        ? `<button class="btn" id="bm-rewrite">Suggest Neutral Rewrite</button><div id="bm-rw-area"></div>`
        : `<div style="margin-top:8px;color:#5fad9c;font-size:12px;">✓ Looks neutral (${pct(d.neutral_score)}% neutral)</div>`;

      renderCard(`
        <div class="hdr">
          <span class="title">Bias Score: ${pct(d.bias_score)}%</span>
          <button class="close" id="bm-close">×</button>
        </div>
        ${rows}
        ${chips}
        ${rwBtn}
      `);

      const btn = shadow.getElementById("bm-rewrite");
      if (btn) btn.addEventListener("click", () => runRewrite(d.scores));
    });
  }

  function applyReplacement(newText) {
    const { editableEl, start, end, range } = lastSelection;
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
    const area = shadow.getElementById("bm-rw-area");
    const btn = shadow.getElementById("bm-rewrite");
    btn.disabled = true;
    btn.textContent = "Rewriting...";

    chrome.runtime.sendMessage({ type: "REWRITE", payload: { text: lastSelection.text, scores } }, (res) => {
      btn.remove();
      if (!res || !res.ok) {
        area.innerHTML = `<div style="margin-top:8px;color:#e06c75;">Rewrite failed: ${res?.error}</div>`;
        return;
      }
      const d = res.data;
      const actionLabel = lastSelection.editableEl ? "Replace Text" : "Copy";
      area.innerHTML = `
        <div style="margin-top:8px;font-size:12px;color:#8a8698;">${d.explanation || ""}</div>
        <div class="rw-box">
          <div class="rw-tag">Casual</div>
          <div class="rw-txt">${d.rewrites.casual}</div>
          <button class="rw-act" data-rw="casual">${actionLabel}</button>
        </div>
        <div class="rw-box">
          <div class="rw-tag">Professional</div>
          <div class="rw-txt">${d.rewrites.professional}</div>
          <button class="rw-act" data-rw="professional">${actionLabel}</button>
        </div>
      `;
      area.querySelectorAll(".rw-act").forEach((b) => {
        b.addEventListener("click", () => {
          const val = d.rewrites[b.dataset.rw];
          const replaced = applyReplacement(val);
          if (!replaced) b.textContent = "Copied!";
        });
      });
    });
  }

  document.addEventListener("mouseup", (e) => {
    if (host && e.composedPath().includes(host)) return;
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
})();
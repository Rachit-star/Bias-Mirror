// Switch to "http://127.0.0.1:8000" while testing locally, or keep HF Space URL once pushed!
const API_BASE = "https://noire2903-bias-mirror-api.hf.space";

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "ANALYZE" || msg.type === "REWRITE") {
    const endpoint = msg.type === "ANALYZE" ? "/api/analyze" : "/api/rewrite";
    fetch(`${API_BASE}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(msg.payload),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "API error");
        sendResponse({ ok: true, data });
      })
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
});
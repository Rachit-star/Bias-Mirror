const API_BASE = "https://noire2903-bias-mirror-api.hf.space";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "bias-mirror-check",
      title: "Check with Bias Mirror",
      contexts: ["selection"],
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "bias-mirror-check" && tab?.id) {
    chrome.tabs.sendMessage(
      tab.id,
      {
        type: "CONTEXT_CHECK",
        text: (info.selectionText || "").trim(),
      },
      { frameId: info.frameId }
    ).catch(() => {});
  }
});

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
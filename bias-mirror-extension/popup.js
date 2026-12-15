const defaultSettings = {
  enabled: true,
  floatingPill: false, // Default is OFF so highlights never annoy you!
};

document.addEventListener("DOMContentLoaded", () => {
  const toggleEnabled = document.getElementById("toggle-enabled");
  const togglePill = document.getElementById("toggle-pill");

  chrome.storage.local.get(defaultSettings, (settings) => {
    toggleEnabled.checked = settings.enabled;
    togglePill.checked = settings.floatingPill;
    togglePill.disabled = !settings.enabled;
  });

  toggleEnabled.addEventListener("change", () => {
    const isEnabled = toggleEnabled.checked;
    togglePill.disabled = !isEnabled;
    chrome.storage.local.set({ enabled: isEnabled });
  });

  togglePill.addEventListener("change", () => {
    chrome.storage.local.set({ floatingPill: togglePill.checked });
  });
});
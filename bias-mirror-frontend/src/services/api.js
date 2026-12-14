import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE || "http://localhost:8000/api",
  timeout: 35000,
});

export const analyzeText = (text) => api.post("/analyze", { text });

export const rewriteText = (text, scoresOrLabel) => {
  if (scoresOrLabel && typeof scoresOrLabel === "object") {
    return api.post("/rewrite", { text, scores: scoresOrLabel });
  }
  return api.post("/rewrite", { text, label: scoresOrLabel });
};

export default api;
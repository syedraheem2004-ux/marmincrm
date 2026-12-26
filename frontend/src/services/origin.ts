const target = import.meta.env.VITE_API_URL;
export const apiOrigin =
  target === "same-origin" ? "" : (target || "http://127.0.0.1:8000").replace(/\/+$/, "");

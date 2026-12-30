import { apiOrigin } from "./origin";
import { useEffect, useState } from "react";
import axios from "axios";
import { getToken } from "./authService";
import { useAuth } from "../context/useAuth";

export const api = axios.create({
  baseURL: apiOrigin + "/api/v1",
  timeout: 35000,
});
api.interceptors.request.use((config) => {
  // Participant links authenticate independently of the employee session.
  if (config.url === "/ops/portal" || config.url?.startsWith("/ops/portal/")) {
    config.headers.delete("Authorization");
  } else {
    const token = getToken();
    if (token) config.headers.Authorization = "Bearer " + token;
  }
  return config;
});

export function message(error: unknown) {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) return detail.map((x) => x.msg).join(", ");
    if (error.response?.status === 403) return "Access restricted to your department.";
  }
  return "Request failed. Check your connection and try again.";
}

export function useData<T>(url: string, interval = 0) {
  const [result, setResult] = useState<{ url: string; data: T }>();
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const { logout } = useAuth();
  useEffect(() => {
 if(!url)return;
    const controller = new AbortController();
    const fetchData = () =>
      api
        .get<T>(url, { signal: controller.signal })
        .then(({ data }) => {
          if (!controller.signal.aborted) {
            setResult({ url, data });
            setError("");
          }
        })
        .catch((e) => {
          if (controller.signal.aborted) return;
          if (e.response?.status === 401) logout();
          else setError(message(e));
        });
    void fetchData();
    const timer = interval ? window.setInterval(fetchData, interval) : undefined;
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [url, version, interval, logout]);
  return {
    data: result?.url === url ? result.data : undefined,
    error,
    refresh: () => setVersion((v) => v + 1),
  };
}

export const dateTime = (value?: string) => (value ? new Date(value).toLocaleString() : "—");

export async function pages<T>(fetchPage: (page: number) => Promise<[T[], number]>) {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const [batch, total] = await fetchPage(page);
    rows.push(...batch);
    if (!batch.length || rows.length >= total) return rows;
  }
}

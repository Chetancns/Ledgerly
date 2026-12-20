import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import Cookies from "js-cookie";
import { initCsrf } from "./auth";

const BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://192.168.1.50:3001";
const REQUEST_TIMEOUT = 90_000;
export const SESSION_EXPIRED_EVENT = "ledgerly:session-expired";

const api = axios.create({
  baseURL: BASE,
  withCredentials: true,
});

type RetriableRequest = InternalAxiosRequestConfig & { _retry?: boolean };

api.interceptors.request.use(async (config) => {
  const method = config.method?.toLowerCase();
  const path = config.url?.split("?")[0];
  const isLongRunningGet = path === "/reports/ai-insights" || path === "/budgets/ai-suggestions";
  // This legacy GET changes data, so a client timeout could leave its outcome uncertain.
  const isPayment = /^\/debts\/[^/]+\/pay-early$/.test(path || "");

  if (!config.timeout && ((method === "get" && !isLongRunningGet && !isPayment) || path === "/auth/refresh")) {
    config.timeout = REQUEST_TIMEOUT;
  }

  if (method && ["post", "put", "patch", "delete"].includes(method)) {
    const res = await initCsrf();
    const token = res.data?.csrfToken;
    if (token) {
      Cookies.set("XSRF-TOKEN", token, {
        sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
        secure: process.env.NODE_ENV === "production",
      });
      config.headers["X-CSRF-Token"] = token;
    }
  }

  return config;
});

let refreshPromise: Promise<void> | null = null;

function refreshSession(): Promise<void> {
  if (!refreshPromise) {
    refreshPromise = api.post("/auth/refresh")
      .then(() => undefined)
      .catch((error: unknown) => {
        if (axios.isAxiosError(error) && error.response?.status === 401 &&
            error.config?.url?.split("?")[0] === "/auth/refresh" && typeof window !== "undefined") {
          window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
        }
        throw error;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as RetriableRequest | undefined;
    const path = original?.url?.split("?")[0];
    const isAuthOperation = path === "/auth/refresh" || path === "/auth/login" ||
      path === "/auth/register" || path === "/auth/logout" || path === "/auth/csrf-token";

    if (error.response?.status !== 401 || !original || original._retry || isAuthOperation) {
      return Promise.reject(error);
    }

    original._retry = true;
    await refreshSession();
    return api(original);
  }
);

export default api;

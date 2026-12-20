import { AxiosAdapter, AxiosError, AxiosResponse, InternalAxiosRequestConfig } from "axios";
import api, { SESSION_EXPIRED_EVENT } from "./api";

const originalAdapter = api.defaults.adapter;

function response(config: InternalAxiosRequestConfig, status: number, data: unknown = {}): AxiosResponse {
  return { config, status, data, statusText: String(status), headers: {} };
}

function reject(config: InternalAxiosRequestConfig, status: number): never {
  throw new AxiosError(`HTTP ${status}`, undefined, config, undefined, response(config, status));
}

afterEach(() => {
  api.defaults.adapter = originalAdapter;
  jest.restoreAllMocks();
});

describe("session refresh", () => {
  it("shares one refresh and retries concurrent unauthorized requests", async () => {
    let refreshed = false;
    let releaseRefresh: () => void = () => {};
    let bothUnauthorized: () => void = () => {};
    let unauthorizedCount = 0;
    const bothStarted = new Promise<void>((resolve) => { bothUnauthorized = resolve; });
    const pendingRefresh = new Promise<void>((resolve) => { releaseRefresh = resolve; });
    const requests: string[] = [];
    api.defaults.adapter = (async (config) => {
      requests.push(config.url!);
      if (config.url === "/auth/csrf-token") return response(config, 200, { csrfToken: "csrf" });
      if (config.url === "/auth/refresh") {
        await pendingRefresh;
        refreshed = true;
        return response(config, 200);
      }
      if (!refreshed) {
        unauthorizedCount += 1;
        if (unauthorizedCount === 2) bothUnauthorized();
        return reject(config, 401);
      }
      return response(config, 200, { ok: true });
    }) satisfies AxiosAdapter;

    const first = api.get("/first");
    const second = api.get("/second");
    await bothStarted;
    releaseRefresh();
    const results = await Promise.all([first, second]);
    expect(results.map((result) => result.data.ok)).toEqual([true, true]);
    expect(requests.filter((url) => url === "/auth/refresh")).toHaveLength(1);
  });

  it("rejects all waiting requests and signals an expired session when refresh returns 401", async () => {
    let releaseRefresh: () => void = () => {};
    let bothUnauthorized: () => void = () => {};
    let unauthorizedCount = 0;
    const bothStarted = new Promise<void>((resolve) => { bothUnauthorized = resolve; });
    const pendingRefresh = new Promise<void>((resolve) => { releaseRefresh = resolve; });
    const expired = jest.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    const refresh = jest.fn();
    api.defaults.adapter = (async (config) => {
      if (config.url === "/auth/csrf-token") return response(config, 200, { csrfToken: "csrf" });
      if (config.url === "/auth/refresh") {
        refresh();
        await pendingRefresh;
        return reject(config, 401);
      }
      unauthorizedCount += 1;
      if (unauthorizedCount === 2) bothUnauthorized();
      return reject(config, 401);
    }) satisfies AxiosAdapter;

    const settled = Promise.allSettled([api.get("/first"), api.get("/second")]);
    await bothStarted;
    releaseRefresh();
    expect((await settled).map((result) => result.status)).toEqual(["rejected", "rejected"]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(expired).toHaveBeenCalledTimes(1);
    window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  });

  it("does not expire a session on refresh 503 or refresh invalid login credentials", async () => {
    const expired = jest.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    const urls: string[] = [];
    api.defaults.adapter = (async (config) => {
      urls.push(config.url!);
      if (config.url === "/auth/csrf-token") return response(config, 200, { csrfToken: "csrf" });
      if (config.url === "/auth/refresh") return reject(config, 503);
      return reject(config, 401);
    }) satisfies AxiosAdapter;

    await expect(api.get("/first")).rejects.toMatchObject({ response: { status: 503 } });
    const count = urls.filter((url) => url === "/auth/refresh").length;
    await expect(api.post("/auth/login")).rejects.toMatchObject({ response: { status: 401 } });
    expect(urls.filter((url) => url === "/auth/refresh")).toHaveLength(count);
    expect(expired).not.toHaveBeenCalled();
    window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  });

  it("does not treat a CSRF preflight 401 as a rejected refresh token", async () => {
    const expired = jest.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    api.defaults.adapter = (async (config) => reject(config, 401)) satisfies AxiosAdapter;

    await expect(api.get("/first")).rejects.toMatchObject({
      response: { status: 401 },
      config: { url: "/auth/csrf-token" },
    });
    expect(expired).not.toHaveBeenCalled();
    window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  });

  it("bounds ordinary reads and refresh without limiting AI requests", async () => {
    const timeouts: Record<string, number | undefined> = {};
    api.defaults.adapter = (async (config) => {
      timeouts[config.url!] = config.timeout;
      if (config.url === "/auth/csrf-token") return response(config, 200, { csrfToken: "csrf" });
      return response(config, 200);
    }) satisfies AxiosAdapter;

    await api.get("/auth/me");
    await api.post("/auth/refresh");
    await api.get("/reports/ai-insights");
    await api.post("/ai/image");
    await api.get("/debts/1/pay-early");
    expect(timeouts["/auth/me"]).toBe(90_000);
    expect(timeouts["/auth/refresh"]).toBe(90_000);
    expect(timeouts["/reports/ai-insights"]).toBe(0);
    expect(timeouts["/ai/image"]).toBe(0);
    expect(timeouts["/debts/1/pay-early"]).toBe(0);
  });
});

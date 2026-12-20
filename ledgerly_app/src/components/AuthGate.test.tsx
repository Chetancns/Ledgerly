import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { AxiosHeaders } from "axios";
import { AuthProvider } from "@/context/AuthContext";
import { getCurrentUser } from "@/services/auth";
import { SESSION_EXPIRED_EVENT } from "@/services/api";
import AuthGate from "./AuthGate";

const mockRouter = { pathname: "/", replace: jest.fn() };
jest.mock("next/router", () => ({ useRouter: () => mockRouter }));
jest.mock("@/services/auth", () => ({
  getCurrentUser: jest.fn(),
  login: jest.fn(),
  signup: jest.fn(),
  logout: jest.fn(),
  initCsrf: jest.fn(),
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  mockRouter.pathname = "/";
  mockRouter.replace.mockReset();
  jest.mocked(getCurrentUser).mockReset();
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe("session startup", () => {
  it.each([
    ["network failure", new Error("network unavailable")],
    ["timeout", Object.assign(new Error("timeout"), { isAxiosError: true, code: "ECONNABORTED" })],
    ["503", Object.assign(new Error("unavailable"), { isAxiosError: true, response: { status: 503 } })],
    ["an unauthorized CSRF request", Object.assign(new Error("unauthorized"), { isAxiosError: true, response: { status: 401 } })],
  ])("offers retry after %s and mounts the page only after recovery", async (_label, failure) => {
    let rejectCheck: (error: Error) => void = () => {};
    jest.mocked(getCurrentUser)
      .mockImplementationOnce(() => new Promise((_, reject) => { rejectCheck = reject; }))
      .mockResolvedValueOnce({
        data: { user: { id: "1", name: "Test" } },
        status: 200,
        statusText: "OK",
        headers: {},
        config: { headers: new AxiosHeaders() },
      });

    await act(async () => {
      root.render(<AuthProvider><AuthGate><p>Protected dashboard</p></AuthGate></AuthProvider>);
    });
    expect(container.textContent).toContain("Checking your session");
    expect(container.textContent).not.toContain("Protected dashboard");

    await act(async () => rejectCheck(failure));
    expect(container.textContent).toContain("Unable to connect");
    expect(mockRouter.replace).not.toHaveBeenCalled();

    await act(async () => container.querySelector("button")!.click());
    expect(container.textContent).toContain("Protected dashboard");
    expect(getCurrentUser).toHaveBeenCalledTimes(2);
  });

  it("redirects only after the session is confirmed invalid", async () => {
    const error = Object.assign(new Error("unauthorized"), {
      isAxiosError: true, response: { status: 401 },
    });
    let rejectCheck: (error: Error) => void = () => {};
    jest.mocked(getCurrentUser).mockImplementationOnce(() => new Promise((_, reject) => { rejectCheck = reject; }));
    await act(async () => {
      root.render(<AuthProvider><AuthGate><p>Protected dashboard</p></AuthGate></AuthProvider>);
    });
    await act(async () => {
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
      rejectCheck(error);
    });
    expect(mockRouter.replace).toHaveBeenCalledWith("/login");
    expect(container.textContent).not.toContain("Protected dashboard");
  });

  it("redirects if an authenticated session later expires", async () => {
    jest.mocked(getCurrentUser).mockResolvedValueOnce({
      data: { user: { id: "1" } },
      status: 200,
      statusText: "OK",
      headers: {},
      config: { headers: new AxiosHeaders() },
    });
    await act(async () => {
      root.render(<AuthProvider><AuthGate><p>Protected dashboard</p></AuthGate></AuthProvider>);
    });
    expect(container.textContent).toContain("Protected dashboard");
    await act(async () => { window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT)); });
    expect(mockRouter.replace).toHaveBeenCalledWith("/login");
    expect(container.textContent).not.toContain("Protected dashboard");
  });

  it("keeps the existing demo page public", async () => {
    mockRouter.pathname = "/demo";
    await act(async () => {
      root.render(<AuthProvider><AuthGate><p>Demo</p></AuthGate></AuthProvider>);
    });
    expect(container.textContent).toContain("Demo");
    expect(getCurrentUser).not.toHaveBeenCalled();
  });
});

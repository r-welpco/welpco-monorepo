import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiClientError,
  EmailVerificationRequiredError,
  apiClient,
  configureApiClient,
  type AuthContext,
} from "./client";

const BASE_URL = "http://bff.test";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** The `[url, init]` of the nth fetch call. */
function call(fetchMock: ReturnType<typeof vi.fn>, n = 0) {
  const [url, init] = fetchMock.mock.calls[n] as [string, RequestInit & { headers: Record<string, string> }];
  return { url, init, headers: init.headers };
}

describe("apiClient", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let auth: AuthContext;
  let onUnauthorized: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    auth = { token: "access-1", actingRole: null };
    onUnauthorized = vi.fn<() => void>();
    configureApiClient({
      baseUrl: BASE_URL,
      getAuthContext: async () => auth,
      onUnauthorized,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe("request building", () => {
    it("prefixes the base URL and sends the bearer token", async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ id: "b1" }));

      await expect(apiClient.get("/api/bookings/b1")).resolves.toEqual({ id: "b1" });

      const { url, init, headers } = call(fetchMock);
      expect(url).toBe(`${BASE_URL}/api/bookings/b1`);
      expect(init.method).toBe("GET");
      expect(headers.Authorization).toBe("Bearer access-1");
      expect(headers["Content-Type"]).toBe("application/json");
    });

    it("adds query params and leaves out undefined ones", async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse([]));

      await apiClient.get("/api/disputes", { params: { page: 2, open: false, status: undefined } });

      expect(call(fetchMock).url).toBe(`${BASE_URL}/api/disputes?page=2&open=false`);
    });

    it("adds no question mark when every param is undefined", async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse([]));

      await apiClient.get("/api/disputes", { params: { status: undefined } });

      expect(call(fetchMock).url).toBe(`${BASE_URL}/api/disputes`);
    });

    it("sends the acting role for dual-role accounts", async () => {
      auth = { token: "access-1", actingRole: "customer" };
      fetchMock.mockResolvedValueOnce(jsonResponse({}));

      await apiClient.get("/api/profiles/me");

      expect(call(fetchMock).headers["X-Welpco-Role"]).toBe("customer");
    });

    it("sends no role header when there is no acting role", async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({}));

      await apiClient.get("/api/profiles/me");

      expect(call(fetchMock).headers).not.toHaveProperty("X-Welpco-Role");
    });

    it("keeps a role header the caller set explicitly", async () => {
      auth = { token: "access-1", actingRole: "customer" };
      fetchMock.mockResolvedValueOnce(jsonResponse({}));

      await apiClient.get("/api/profiles/me", { headers: { "X-Welpco-Role": "welper" } });

      expect(call(fetchMock).headers["X-Welpco-Role"]).toBe("welper");
    });

    it("serialises the body for POST, PUT and PATCH, and uses the right methods", async () => {
      fetchMock.mockImplementation(async () => jsonResponse({}));

      await apiClient.post("/a", { n: 1 });
      await apiClient.put("/b", { n: 2 });
      await apiClient.patch("/c", { n: 3 });
      await apiClient.delete("/d");

      expect(fetchMock.mock.calls.map(([, init]) => [init.method, init.body])).toEqual([
        ["POST", '{"n":1}'],
        ["PUT", '{"n":2}'],
        ["PATCH", '{"n":3}'],
        ["DELETE", undefined],
      ]);
    });

    it("returns null for a response without a JSON body", async () => {
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

      await expect(apiClient.delete("/api/favorites/w1")).resolves.toBeNull();
    });
  });

  describe("signed-out requests", () => {
    it("fails without calling the BFF when there is no token", async () => {
      auth = { token: null, actingRole: null };

      await expect(apiClient.get("/api/profiles/me")).rejects.toMatchObject({
        name: "ApiClientError",
        statusCode: 401,
        code: "NO_TOKEN",
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("skipAuth sends no token and does not ask for one", async () => {
      const getAuthContext = vi.fn();
      configureApiClient({ baseUrl: BASE_URL, getAuthContext });
      fetchMock.mockResolvedValueOnce(jsonResponse({ accessToken: "a" }));

      await apiClient.post("/api/auth/login", { email: "a@b.c" }, { skipAuth: true });

      expect(getAuthContext).not.toHaveBeenCalled();
      expect(call(fetchMock).headers).not.toHaveProperty("Authorization");
    });

    it("skipAuth reports a 401 as it is, without the session retry", async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ message: "Invalid credentials", statusCode: 401 }, 401));

      await expect(
        apiClient.post("/api/auth/login", { email: "a@b.c" }, { skipAuth: true }),
      ).rejects.toMatchObject({ message: "Invalid credentials", statusCode: 401 });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(onUnauthorized).not.toHaveBeenCalled();
    });
  });

  describe("expired sessions (401)", () => {
    it("refreshes once and retries with the new token", async () => {
      onUnauthorized.mockImplementation(async () => {
        auth = { token: "access-2", actingRole: null };
      });
      fetchMock
        .mockResolvedValueOnce(jsonResponse({ message: "Unauthorized" }, 401))
        .mockResolvedValueOnce(jsonResponse({ ok: true }));

      await expect(apiClient.get("/api/profiles/me")).resolves.toEqual({ ok: true });

      expect(onUnauthorized).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(call(fetchMock, 0).headers.Authorization).toBe("Bearer access-1");
      expect(call(fetchMock, 1).headers.Authorization).toBe("Bearer access-2");
    });

    it("gives up after one retry and reports the session as expired", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      fetchMock.mockImplementation(async () => jsonResponse({ message: "Unauthorized" }, 401));

      await expect(apiClient.get("/api/profiles/me")).rejects.toMatchObject({
        message: "Session expired. Please login again.",
        statusCode: 401,
      });

      expect(onUnauthorized).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("stops when the refresh left no token", async () => {
      onUnauthorized.mockImplementation(async () => {
        auth = { token: null, actingRole: null };
      });
      fetchMock.mockResolvedValueOnce(jsonResponse({ message: "Unauthorized" }, 401));

      await expect(apiClient.get("/api/profiles/me")).rejects.toMatchObject({ code: "NO_TOKEN" });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe("error mapping", () => {
    it("carries the BFF message, status, code and body", async () => {
      const body = { message: "Add a card first", statusCode: 400, code: "PAYMENT_METHOD_REQUIRED" };
      fetchMock.mockResolvedValueOnce(jsonResponse(body, 400));

      const error = await apiClient.post("/api/bookings", {}).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ApiClientError);
      expect(error).toMatchObject({
        message: "Add a card first",
        statusCode: 400,
        code: "PAYMENT_METHOD_REQUIRED",
        body,
      });
    });

    it("falls back to the HTTP status when the body is not JSON", async () => {
      fetchMock.mockResolvedValueOnce(new Response("<html>Bad gateway</html>", { status: 502, statusText: "Bad Gateway" }));

      const error = (await apiClient.get("/api/health").catch((e: unknown) => e)) as ApiClientError;

      expect(error).toBeInstanceOf(ApiClientError);
      expect(error.statusCode).toBe(502);
      expect(error.message).toBe("Bad Gateway");
      expect(error.body).toBeUndefined();
    });

    it("raises EmailVerificationRequiredError for the email verification gate", async () => {
      const body = { message: "Verify your email", statusCode: 403, code: "EMAIL_VERIFICATION_REQUIRED" };
      fetchMock.mockResolvedValueOnce(jsonResponse(body, 403));

      const error = await apiClient.post("/api/bookings", {}).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(EmailVerificationRequiredError);
      expect(error).toMatchObject({ statusCode: 403, code: "EMAIL_VERIFICATION_REQUIRED", body });
    });

    it("keeps an ordinary 403 as a plain ApiClientError", async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ message: "Forbidden", statusCode: 403 }, 403));

      const error = await apiClient.get("/api/admin").catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ApiClientError);
      expect(error).not.toBeInstanceOf(EmailVerificationRequiredError);
    });

    it("reports a request that never reached the BFF with status 0", async () => {
      fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));

      await expect(apiClient.get("/api/profiles/me")).rejects.toMatchObject({
        name: "ApiClientError",
        message: "Failed to fetch",
        statusCode: 0,
      });
    });
  });
});

describe("apiClient before configureApiClient()", () => {
  it("fails with a clear setup error", async () => {
    vi.resetModules();
    const fresh = await import("./client");

    await expect(fresh.apiClient.get("/api/health")).rejects.toThrow(/not configured/);
  });
});

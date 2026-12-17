import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  alertHost,
  clearStaffToken,
  isFinalAnswer,
  resolveAlertHostFromUmSystem,
  setAlertHost,
  setStaffToken,
  staffBlob,
  staffGet,
  staffPost,
  staffToken,
  umExchange,
  umLogin,
} from "./api";

const assign = vi.fn();

function answer(status: number, body: unknown) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    void url;
    void init;
    return new Response(JSON.stringify(body), { status });
  });
}

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
  vi.stubGlobal("window", { location: { assign } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  assign.mockReset();
});

describe("a staff request", () => {
  it("signs out and goes to login when the session is refused", async () => {
    setStaffToken("t1");
    setAlertHost("https://shop.invalid");
    vi.stubGlobal("fetch", answer(401, { error: { code: "AU-401-005", message: "session invalid" } }));
    await expect(staffGet("/dashboard/events")).rejects.toMatchObject({ status: 401 });
    expect(staffToken()).toBe("");
    expect(alertHost()).toBe("https://default.invalid");
    expect(assign).toHaveBeenCalledWith("/login");
  });

  it("tells login that a refused action was not done", async () => {
    setStaffToken("t1");
    vi.stubGlobal("fetch", answer(401, {}));
    await expect(staffPost("/emergency/trigger", {})).rejects.toMatchObject({ status: 401 });
    expect(assign).toHaveBeenCalledWith("/login?notice=not-done");
  });

  it("still tells login so when a poll ended the session first", async () => {
    setStaffToken("t1");
    vi.stubGlobal("fetch", async () => {
      clearStaffToken();
      return new Response("{}", { status: 401 });
    });
    await expect(staffPost("/emergency/trigger", {})).rejects.toMatchObject({ status: 401 });
    expect(assign).toHaveBeenCalledWith("/login?notice=not-done");
  });

  it("keeps the session when the identity service cannot answer", async () => {
    setStaffToken("t1");
    vi.stubGlobal("fetch", answer(503, { error: { code: "AU-503-001", message: "unavailable" } }));
    await expect(staffGet("/dashboard/events")).rejects.toMatchObject({ status: 503 });
    expect(staffToken()).toBe("t1");
    expect(assign).not.toHaveBeenCalled();
  });

  it("does not end a newer session on a late 401 for the old one", async () => {
    setStaffToken("old");
    vi.stubGlobal("fetch", async () => {
      setStaffToken("new");
      return new Response("{}", { status: 401 });
    });
    await expect(staffGet("/dashboard/summary")).rejects.toBeInstanceOf(ApiError);
    expect(staffToken()).toBe("new");
    expect(assign).not.toHaveBeenCalled();
  });

  it("sends the token when it downloads a file", async () => {
    setStaffToken("t1");
    const fetchMock = answer(200, "png");
    vi.stubGlobal("fetch", fetchMock);
    await staffBlob("/admin/qr/1/image");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://default.invalid/api/alert/v1/admin/qr/1/image");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer t1" });
  });
});

describe("resolveAlertHostFromUmSystem", () => {
  it("drops the host of whoever signed in before when UM names none", async () => {
    setAlertHost("https://other-client.invalid");
    vi.stubGlobal("fetch", answer(200, { host: "" }));
    await resolveAlertHostFromUmSystem("t1");
    expect(alertHost()).toBe("https://default.invalid");
  });

  it("fails the sign-in, changing nothing, when UM cannot say", async () => {
    setAlertHost("https://shop.invalid");
    vi.stubGlobal("fetch", answer(503, {}));
    await expect(resolveAlertHostFromUmSystem("t1")).rejects.toThrow("ขัดข้องชั่วคราว");
    expect(alertHost()).toBe("https://shop.invalid");
  });

  it("uses the host UM names", async () => {
    vi.stubGlobal("fetch", answer(200, { host: "https://shop.invalid/" }));
    await resolveAlertHostFromUmSystem("t1");
    expect(alertHost()).toBe("https://shop.invalid");
  });
});

describe("what login says", () => {
  const said = async (status: number) => {
    vi.stubGlobal("fetch", answer(status, { code: "UM", message: "english" }));
    return umLogin("u", "p").catch((err: ApiError) => err.message);
  };
  it("tells a wrong password, a lockout and an outage apart", async () => {
    expect(await said(401)).toContain("ไม่ถูกต้อง");
    expect(await said(429)).toContain("หลายครั้งเกินไป");
    expect(await said(503)).toContain("ขัดข้องชั่วคราว");
  });
  it("does not call a ticket expired when UM is down", async () => {
    vi.stubGlobal("fetch", answer(503, {}));
    await expect(umExchange("t")).rejects.toThrow("ขัดข้องชั่วคราว");
    vi.stubGlobal("fetch", answer(401, {}));
    await expect(umExchange("t")).rejects.toThrow("หมดอายุ");
  });
});

describe("isFinalAnswer", () => {
  it("is true only when asking again cannot help", () => {
    for (const status of [400, 401, 404, 410]) expect(isFinalAnswer(new ApiError("x", "", status))).toBe(true);
    for (const status of [408, 429, 500, 503]) expect(isFinalAnswer(new ApiError("x", "", status))).toBe(false);
    expect(isFinalAnswer(new TypeError("Failed to fetch"))).toBe(false);
  });
});

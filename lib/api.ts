const DEFAULT_HOST = process.env.NEXT_PUBLIC_API_URL ?? "https://api.devper.app";
export const UM_API_URL = `${DEFAULT_HOST}/api/um/v1`;
const ALERT_API_BASE_PATH = "/api/alert/v1";
const ALERT_HOST_KEY = "alert.apiHost";

export function alertHost(): string {
  if (typeof window === "undefined") return DEFAULT_HOST;
  return localStorage.getItem(ALERT_HOST_KEY) ?? DEFAULT_HOST;
}

export function setAlertHost(host: string) {
  localStorage.setItem(ALERT_HOST_KEY, host.replace(/\/$/, ""));
}

export function clearAlertHost() {
  localStorage.removeItem(ALERT_HOST_KEY);
}

function alertApiBase(): string {
  return `${alertHost()}${ALERT_API_BASE_PATH}`;
}

export interface Envelope<T> {
  success: boolean;
  data: T;
  error: { code: string; message: string } | null;
  meta?: { total: number; page: number; limit: number };
}

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const UNAUTHORIZED = 401;
const REQUEST_TIMEOUT = 408;
const TOO_MANY_REQUESTS = 429;
const SERVER_ERROR = 500;

/** Whether the API decided, so asking again gives the same answer. No answer, 408, 429 and 5xx may pass. */
export function isFinalAnswer(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    err.status < SERVER_ERROR &&
    err.status !== REQUEST_TIMEOUT &&
    err.status !== TOO_MANY_REQUESTS
  );
}

async function failure(response: Response): Promise<ApiError> {
  const body = await response.json().catch(() => null);
  const code = body?.error?.code ?? body?.errcode ?? "UNKNOWN";
  const message = body?.error?.message ?? body?.error ?? response.statusText;
  return new ApiError(code, message, response.status);
}

async function request<T>(url: string, init: RequestInit): Promise<Envelope<T>> {
  const response = await fetch(url, init);
  if (!response.ok) throw await failure(response);
  return (await response.json().catch(() => null)) as Envelope<T>;
}

export function jsonHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { "Content-Type": "application/json", ...extra };
}

export function staffToken(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("alert.staffToken") ?? "";
}

export function setStaffToken(token: string) {
  localStorage.setItem("alert.staffToken", token);
}

export function clearStaffToken() {
  localStorage.removeItem("alert.staffToken");
}

export function staffClientId(): string {
  const parts = staffToken().split(".");
  if (parts.length < 2) return "";
  try {
    const payload = JSON.parse(
      atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"))
    ) as { clientId?: string };
    return payload.clientId ?? "";
  } catch {
    return "";
  }
}

export function customerToken(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("alert.sessionToken") ?? "";
}

export function setCustomerToken(token: string) {
  localStorage.setItem("alert.sessionToken", token);
}

export function clearCustomerToken() {
  localStorage.removeItem("alert.sessionToken");
}

export async function publicGet<T>(path: string): Promise<Envelope<T>> {
  return request<T>(alertApiUrl(path), { headers: jsonHeaders() });
}

export async function publicPost<T>(path: string, body?: unknown): Promise<Envelope<T>> {
  return request<T>(alertApiUrl(path), {
    method: "POST",
    headers: jsonHeaders(),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function customerHeaders(): Record<string, string> {
  return jsonHeaders({ "X-Session-Token": customerToken() });
}

export async function customerGet<T>(path: string): Promise<Envelope<T>> {
  return request<T>(alertApiUrl(path), { headers: customerHeaders() });
}

export async function customerPost<T>(path: string, body?: unknown): Promise<Envelope<T>> {
  return request<T>(alertApiUrl(path), {
    method: "POST",
    headers: customerHeaders(),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export async function customerDelete<T>(path: string): Promise<Envelope<T>> {
  return request<T>(alertApiUrl(path), {
    method: "DELETE",
    headers: customerHeaders(),
  });
}

/** Login's notice that the action staff just took was refused, not done. */
export const NOT_DONE_NOTICE = "not-done";

/** Leaves for login, unless another session replaced the refused one meanwhile. */
function endSession(refusedToken: string, wasAction: boolean): void {
  const current = staffToken();
  // A poll may have ended the session first; an action must still be reported.
  if (current !== refusedToken && !(wasAction && current === "")) return;
  clearStaffToken();
  clearAlertHost();
  window.location.assign(wasAction ? `/login?notice=${NOT_DONE_NOTICE}` : "/login");
}

/** Sends a staff request. A 401 ends the session. */
async function staffFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = staffToken();
  const response = await fetch(alertApiUrl(path), {
    ...init,
    headers: jsonHeaders({ Authorization: `Bearer ${token}` }),
  });
  if (response.ok) return response;
  if (response.status === UNAUTHORIZED) endSession(token, init.method !== undefined);
  throw await failure(response);
}

async function staffRequest<T>(path: string, init?: RequestInit): Promise<Envelope<T>> {
  const response = await staffFetch(path, init);
  return (await response.json().catch(() => null)) as Envelope<T>;
}

export function alertApiUrl(path: string): string {
  return `${alertApiBase()}${path}`;
}

export async function staffGet<T>(path: string): Promise<Envelope<T>> {
  return staffRequest<T>(path);
}

/** Downloads a file that needs the staff session, which a plain link cannot send. */
export async function staffBlob(path: string): Promise<Blob> {
  return (await staffFetch(path)).blob();
}

export async function staffPost<T>(path: string, body?: unknown): Promise<Envelope<T>> {
  return staffRequest<T>(path, {
    method: "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export async function staffPut<T>(path: string, body?: unknown): Promise<Envelope<T>> {
  return staffRequest<T>(path, {
    method: "PUT",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

interface LoginResponse {
  accessToken: string;
}

/** What to say when UM could not decide, or null when it did. */
export function umBusyMessage(status: number): string | null {
  if (status === TOO_MANY_REQUESTS) return "ลองหลายครั้งเกินไป กรุณารอสักครู่";
  if (status >= SERVER_ERROR) return "ระบบยืนยันตัวตนขัดข้องชั่วคราว กรุณาลองใหม่";
  return null;
}

function loginMessage(status: number): string {
  if (status === UNAUTHORIZED) return "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง หรือบัญชีนี้ใช้ระบบ Alert ไม่ได้";
  return umBusyMessage(status) ?? "เข้าสู่ระบบไม่สำเร็จ";
}

export async function umLogin(username: string, password: string): Promise<string> {
  const response = await fetch(`${UM_API_URL}/auth/login`, {
    method: "POST",
    headers: jsonHeaders(),
    body: JSON.stringify({ username, password, system: "ALERT" }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError("LOGIN_FAILED", loginMessage(response.status), response.status);
  }
  const token = (body as LoginResponse)?.accessToken ?? body?.data?.accessToken;
  if (!token) {
    throw new ApiError("LOGIN_FAILED", "ไม่พบ token จากระบบยืนยันตัวตน", 500);
  }
  return token;
}

/** Exchanges the one-time ticket UM's Apps page hands over (um-api ADR-0011). */
export async function umExchange(ticket: string): Promise<string> {
  const response = await fetch(`${UM_API_URL}/auth/exchange`, {
    method: "POST",
    headers: jsonHeaders(),
    body: JSON.stringify({ ticket }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = umBusyMessage(response.status) ?? "ลิงก์จาก UM หมดอายุหรือถูกใช้ไปแล้ว เปิดจาก UM อีกครั้งหรือเข้าสู่ระบบ";
    throw new ApiError("TICKET_REFUSED", message, response.status);
  }
  const token = (body as LoginResponse)?.accessToken;
  if (!token) {
    throw new ApiError("LOGIN_FAILED", "ไม่พบ token จากระบบยืนยันตัวตน", 500);
  }
  return token;
}

/** The System a UM token is for. */
export async function umSystemCode(token: string): Promise<string> {
  const response = await fetch(`${UM_API_URL}/auth/system`, {
    headers: jsonHeaders({ Authorization: `Bearer ${token}` }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError("LOGIN_FAILED", "ตรวจสอบระบบไม่สำเร็จ", response.status);
  }
  return body?.systemCode ?? body?.data?.systemCode ?? "";
}

/**
 * Points the app at the signed-in Client's Alert API: the host UM names, or the
 * default when it names none. Throws, changing nothing, when UM cannot say:
 * guessing could raise an alert on another deployment.
 */
export async function resolveAlertHostFromUmSystem(token: string): Promise<void> {
  const response = await fetch(`${UM_API_URL}/auth/system`, {
    headers: jsonHeaders({ Authorization: `Bearer ${token}` }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) {
    const message = umBusyMessage(response.status) ?? "ตรวจสอบระบบไม่สำเร็จ กรุณาลองใหม่";
    throw new ApiError("LOGIN_FAILED", message, response.status);
  }
  const host = body.host ?? body.data?.host;
  if (typeof host === "string" && host.startsWith("http")) {
    setAlertHost(host);
  } else {
    clearAlertHost();
  }
}

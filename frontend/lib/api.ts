import { loadTelegram, telegramData } from "@/lib/telegram";
import type { Me } from "@/types/api";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, unknown> = {},
  ) {
    super(message);
  }

  /** Bitta xabar: maydon xatosi bo'lsa o'sha, bo'lmasa umumiy matn. */
  get detail(): string {
    return firstText(this.fields) ?? this.message;
  }

  /** Maydon xatosining birinchi matni (ichma-ich bo'lsa ham). */
  field(name: string): string | undefined {
    return firstText(this.fields[name]);
  }
}

function firstText(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    for (const item of Object.values(value)) {
      const text = firstText(item);
      if (text) return text;
    }
  }
  return undefined;
}

// Access token faqat xotirada turadi: XSS bo'lsa ham saqlangan token topilmaydi.
let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onSessionLost: () => void = () => {};

export function setSessionLostHandler(handler: () => void) {
  onSessionLost = handler;
}

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  const initData = path.startsWith("store/") && telegramData();
  if (initData) headers.set("X-Telegram-Init-Data", initData); // mijozni server imzo orqali taniydi
  if (typeof init.body === "string") headers.set("Content-Type", "application/json");
  try {
    return await fetch(`/api/v1/${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, "network", "Server bilan aloqa yo'q. Internetni tekshiring.");
  }
}

async function parse<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => null);
  if (response.ok) return body as T;
  const error = body?.error;
  throw new ApiError(
    response.status,
    error?.code ?? "server_error",
    error?.message ?? "Serverda xatolik yuz berdi. Birozdan keyin urinib ko'ring.",
    error?.fields,
  );
}

async function rotate(): Promise<boolean> {
  const response = await send("auth/refresh/", { method: "POST" });
  if (response.status === 401) {
    accessToken = null;
    // Telegram veb-versiyasida cookie yopiq bo'lishi mumkin: seans initData bilan tiklanadi.
    const initData = telegramData();
    return Boolean(initData && (await enterTelegram(initData).catch(() => null)));
  }
  accessToken = (await parse<{ access: string }>(response)).access;
  return true;
}

/** Refresh token bir martalik, shuning uchun yangilash barcha tablarda navbat bilan ketadi. */
function refresh(): Promise<boolean> {
  refreshing ??= (
    "locks" in navigator ? navigator.locks.request("everest-refresh", rotate) : rotate()
  ).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

interface ApiInit {
  method?: string;
  body?: unknown;
  /** Idempotency-Key: takror yuborilsa ham amal bir marta bajariladi. */
  key?: string;
}

async function authorized(path: string, init?: ApiInit): Promise<Response> {
  const body = init?.body;
  const request: RequestInit = {
    method: init?.method,
    headers: init?.key ? { "Idempotency-Key": init.key } : undefined,
    body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
  };
  let response = await send(path, request);
  if (response.status === 401) {
    if (await refresh()) response = await send(path, request);
    if (response.status === 401) onSessionLost();
  }
  return response;
}

export async function api<T>(path: string, init?: ApiInit): Promise<T> {
  return parse<T>(await authorized(path, init));
}

export const newKey = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");

export function upload<T>(path: string, file: File): Promise<T> {
  const body = new FormData();
  body.set("file", file);
  return api<T>(path, { method: "POST", body });
}

/** Himoyalangan fayl: havola orqali emas, token bilan yuklanadi. Android APK da Downloads/EVEREST ga saqlaydi. */
export async function download(path: string, name: string): Promise<void> {
  const response = await authorized(path);
  if (!response.ok) return parse(response);
  const blob = await response.blob();
  const android = (window as unknown as {
    EverestAndroid?: { saveFile?: (base64: string, filename: string, mime: string) => boolean };
  }).EverestAndroid;
  if (android?.saveFile) {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const value = String(reader.result || "");
        resolve(value.includes(",") ? value.split(",")[1] : value);
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    android.saveFile(base64, name, blob.type || "application/octet-stream");
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function query(params: Record<string, string | number | null | undefined>): string {
  const entries = Object.entries(params).flatMap(([key, value]) =>
    value === "" || value == null ? [] : [[key, String(value)]],
  );
  return new URLSearchParams(entries).toString();
}

export async function restoreSession(): Promise<Me | null> {
  await loadTelegram().catch(() => null);
  if (!accessToken && !(await refresh())) return null;
  return api<Me>("auth/me/").catch((error) => {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  });
}

/** Mini App: faol xodimga ERP seansi, boshqalarga null (faqat do'kon). Rejimni server hal qiladi. */
export async function enterTelegram(init_data: string): Promise<Me | null> {
  const response = await send("auth/telegram/", { method: "POST", body: JSON.stringify({ init_data }) });
  const session = await parse<{ mode: "erp" | "store"; access?: string; user?: Me }>(response);
  accessToken = session.access ?? null;
  return session.user ?? null;
}

async function startSession(path: string, body: unknown, method = "POST"): Promise<Me> {
  const response = await send(path, { method, body: JSON.stringify(body) });
  const session = await parse<{ access: string; user: Me }>(response);
  accessToken = session.access;
  return session.user;
}

export const login = (username: string, password: string, code?: string) =>
  startSession("auth/login/", { username, password, code });

/** Kod tasdiqlanadi va shu qurilmaga yangi seans beriladi, boshqalari yopiladi. */
export async function confirmTwoFactor(code: string): Promise<{ user: Me; recoveryCodes: string[] }> {
  const session = await api<{ access: string; user: Me; recovery_codes: string[] }>("auth/2fa/confirm/", { method: "POST", body: { code } });
  accessToken = session.access;
  return { user: session.user, recoveryCodes: session.recovery_codes };
}

export async function changePassword(current_password: string, password: string): Promise<Me> {
  await api("auth/me/"); // access token eskirgan bo'lsa yangilab oladi
  return startSession("auth/change-password/", { current_password, password });
}

export async function unlinkTelegram(): Promise<Me> {
  await api("auth/me/");
  return startSession("telegram/link/", {}, "DELETE");
}

export async function logout(): Promise<void> {
  await parse(await send("auth/logout/", { method: "POST" }));
  accessToken = null;
}

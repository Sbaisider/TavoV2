import { env } from "@/config/env";
import type { ApiEnvelope } from "./types";
import { isApiError, getErrorMessage } from "./types";

function generateRequestId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Fetch JSON from backend API. Builds URL from EXPO_PUBLIC_API_BASE_URL,
 * sends X-Request-Id and Content-Type, parses ApiEnvelope and throws on ok: false.
 * Use credentials: 'include' when backend uses cookies (session/JWT in cookie).
 * Note: React Native cookie handling may require expo-auth-session or react-native-cookies
 * depending on backend; document and add when implementing real auth.
 */
export async function apiFetch<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const baseUrl = env.apiBaseUrl;
  const url = path.startsWith("/") ? `${baseUrl}${path}` : `${baseUrl}/${path}`;
  const requestId = generateRequestId();

  const headers: HeadersInit = {
    "Content-Type": "application/json",
    "X-Request-Id": requestId,
    ...(options?.headers as Record<string, string>),
  };

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: "include",
  });

  const json = (await res.json()) as ApiEnvelope<T>;

  if (isApiError(json)) {
    const message = getErrorMessage(json);
    const err = new Error(message) as Error & { code?: string; requestId?: string };
    err.requestId = json.requestId;
    throw err;
  }

  return json.data;
}

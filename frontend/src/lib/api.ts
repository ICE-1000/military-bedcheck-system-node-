export const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

/**
 * Thin fetch wrapper for calling the backend API. Always sends
 * credentials (cookies) since the Duty Officer session cookie must
 * travel cross-origin between the frontend (e.g. :3000) and the
 * standalone backend (e.g. :4000).
 */
export async function api(path: string, options: RequestInit = {}): Promise<Response> {
  const headers: Record<string, string> = { ...(options.headers as Record<string, string>) };
  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  return fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });
}

export async function apiJson<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await api(path, options);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.formErrors?.[0] || data?.error || "Request failed");
  }
  return data as T;
}

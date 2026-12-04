const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
let refreshInFlight: Promise<boolean> | null = null;

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
}

async function refreshCookieSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = fetch(`${API_URL}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    }).then((response) => response.ok).catch(() => false).finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const request = () => fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...options.headers },
  });

  let response = await request();
  const isAuthEndpoint = path.startsWith("/auth/") || path === "/admin/login";
  if (response.status === 401 && !isAuthEndpoint && await refreshCookieSession()) {
    response = await request();
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiError(Array.isArray(body.message) ? body.message.join(", ") : body.message || "Request failed", response.status);
  }
  return response.json() as Promise<T>;
}

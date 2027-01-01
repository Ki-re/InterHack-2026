import { authToken, rejectToken } from "@/auth/token";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function resolveApiBaseUrl(rawUrl: string | undefined, isProd: boolean): string {
  const trimmed = rawUrl?.trim().replace(/\/+$/, "");
  if (trimmed) return trimmed;
  return isProd ? "/api" : "http://localhost:8000";
}

export const API_BASE_URL = resolveApiBaseUrl(
  import.meta.env?.VITE_API_URL,
  Boolean(import.meta.env?.PROD),
);

function toApiUrl(path: string): string {
  return path.startsWith("http")
    ? path
    : `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

/** The token goes to this API and nowhere else; the sign-in carries none. Compares resolved addresses. */
export function takesBearer(url: string, base: string, page?: string): boolean {
  const root = new URL(`${base}/`, page);
  const { origin, pathname } = new URL(url, page);
  return (
    origin === root.origin &&
    pathname.startsWith(root.pathname) &&
    pathname !== `${root.pathname}auth/login`
  );
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const url = toApiUrl(path);
  const token = takesBearer(url, API_BASE_URL, globalThis.location?.href) ? authToken() : null;
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(url, { ...init, headers });

  if (token && response.status === 401) rejectToken(token);
  if (!response.ok) {
    const detail = await getErrorDetail(response);
    throw new ApiError(detail || `Request failed with ${response.status}`, response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

async function getErrorDetail(response: Response): Promise<string> {
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    const payload = (await response.json()) as { detail?: unknown };
    if (typeof payload.detail === "string") {
      return payload.detail;
    }

    if (Array.isArray(payload.detail)) {
      return payload.detail
        .map((item) => {
          if (typeof item === "object" && item !== null && "msg" in item) {
            return String(item.msg);
          }
          return null;
        })
        .filter((message): message is string => Boolean(message))
        .join(" ");
    }
  }

  return response.text();
}

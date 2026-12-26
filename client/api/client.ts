import type { ApiErrorBody, ApiErrorCode } from "@shared/types";

export class ApiClientError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;

  constructor(status: number, code: ApiErrorCode, message: string) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
  }
}

const FALLBACK_TEXT: Record<ApiErrorCode, string> = {
  unauthenticated: "Your session expired. Sign in again.",
  forbidden: "You do not have permission to do that.",
  not_found: "Not found.",
  validation_error: "Check the values you entered.",
  conflict: "That action conflicts with the current state.",
  invite_invalid: "This invite link is not valid.",
  invite_expired: "This invite link has expired.",
  invite_revoked: "This invite link was revoked.",
  invite_exhausted: "This invite link has reached its use limit.",
  already_member: "You are already linked to this teacher.",
  unsupported_media_type: "Unsupported request format.",
  internal_error: "Something went wrong. Try again.",
};

function codeForStatus(status: number): ApiErrorCode {
  if (status === 401) return "unauthenticated";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 409) return "conflict";
  if (status === 415) return "unsupported_media_type";
  return "internal_error";
}

export function toApiError(status: number, body: unknown): ApiClientError {
  const error = (body as ApiErrorBody | null)?.error;
  if (error && typeof error.code === "string") {
    return new ApiClientError(status, error.code, error.message || FALLBACK_TEXT[error.code]);
  }
  const code = codeForStatus(status);
  return new ApiClientError(status, code, FALLBACK_TEXT[code]);
}

export function describeApiError(err: unknown): string {
  if (err instanceof ApiClientError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return FALLBACK_TEXT.internal_error;
}

export function errorCodeOf(err: unknown): ApiErrorCode | null {
  return err instanceof ApiClientError ? err.code : null;
}

type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE";

async function request<T>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(`/api${path}`, {
    method,
    credentials: "include",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  let parsed: unknown = null;
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      parsed = null;
    }
  }
  if (!res.ok) throw toApiError(res.status, parsed);
  return parsed as T;
}

export const api = {
  get: <T>(path: string): Promise<T> => request<T>("GET", path),
  post: <T>(path: string, body?: unknown): Promise<T> => request<T>("POST", path, body),
  patch: <T>(path: string, body?: unknown): Promise<T> => request<T>("PATCH", path, body),
  del: <T = void>(path: string): Promise<T> => request<T>("DELETE", path),
};

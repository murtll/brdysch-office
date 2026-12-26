import type { ApiErrorCode } from "../../shared/types";

export const ERROR_STATUS: Record<ApiErrorCode, number> = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  validation_error: 400,
  conflict: 409,
  invite_invalid: 404,
  invite_expired: 410,
  invite_revoked: 410,
  invite_exhausted: 410,
  already_member: 409,
  unsupported_media_type: 415,
  internal_error: 500,
};

const DEFAULT_MESSAGES: Record<ApiErrorCode, string> = {
  unauthenticated: "Sign in to continue",
  forbidden: "You do not have access to this resource",
  not_found: "Not found",
  validation_error: "Invalid request",
  conflict: "That action is not allowed right now",
  invite_invalid: "Invite link is not valid",
  invite_expired: "Invite link has expired",
  invite_revoked: "Invite link was revoked",
  invite_exhausted: "Invite link has been used up",
  already_member: "You are already linked to this teacher",
  unsupported_media_type: "Unsupported media type",
  internal_error: "Something went wrong",
};

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;

  constructor(code: ApiErrorCode, message?: string) {
    super(message ?? DEFAULT_MESSAGES[code]);
    this.name = "ApiError";
    this.code = code;
    this.status = ERROR_STATUS[code];
  }
}

export type Fail = { ok: false; error: ApiErrorCode };

export function fail(error: ApiErrorCode): Fail {
  return { ok: false, error };
}

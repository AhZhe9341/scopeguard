import { randomUUID } from "node:crypto";

export interface RequestHeaderOptions {
  csrfToken?: string | null;
  idempotencyKey?: string;
  contentType?: string;
}

export interface ApiErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
  };
}

export function normalizeOpportunityCode(rawCode: string): string {
  return rawCode.trim().toUpperCase();
}

export function generateIdempotencyKey(): string {
  return randomUUID();
}

export function buildCsrfHeaders(options: RequestHeaderOptions = {}): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": options.contentType ?? "application/json",
  };

  if (options.csrfToken && options.csrfToken.trim().length > 0) {
    headers["X-CSRF-Token"] = options.csrfToken.trim();
  }

  if (options.idempotencyKey && options.idempotencyKey.trim().length > 0) {
    headers["Idempotency-Key"] = options.idempotencyKey.trim();
  }

  return headers;
}

export function extractApiErrorMessage(payload: unknown, fallback = "Request failed"): string {
  if (typeof payload === "object" && payload !== null) {
    const record = payload as ApiErrorEnvelope;
    const msg = record.error?.message;
    if (typeof msg === "string" && msg.trim().length > 0) {
      return msg;
    }
  }
  return fallback;
}

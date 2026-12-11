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

function fallbackUuidV4(): string {
  const bytes = new Uint8Array(16);
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.getRandomValues === "function") {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  // Set UUID v4 version (0100) and RFC 4122 variant (10xx) bits.
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
  return [
    hex.slice(0, 4).join(""),
    hex.slice(4, 6).join(""),
    hex.slice(6, 8).join(""),
    hex.slice(8, 10).join(""),
    hex.slice(10, 16).join(""),
  ].join("-");
}

export function generateIdempotencyKey(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === "function") {
    return webCrypto.randomUUID();
  }
  return fallbackUuidV4();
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

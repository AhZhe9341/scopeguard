export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const CSRF_STORAGE_KEY = "scopeguard.csrf_token";

function resolveStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function loadCsrfToken(storage?: StorageLike): string {
  const target = resolveStorage(storage);
  if (!target) return "";
  try {
    return target.getItem(CSRF_STORAGE_KEY)?.trim() ?? "";
  } catch {
    return "";
  }
}

export function saveCsrfToken(token: string, storage?: StorageLike): void {
  const target = resolveStorage(storage);
  if (!target) return;
  const normalized = token.trim();
  try {
    if (!normalized) {
      target.removeItem(CSRF_STORAGE_KEY);
      return;
    }
    target.setItem(CSRF_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage errors in restricted browser privacy modes.
  }
}

export function clearCsrfToken(storage?: StorageLike): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.removeItem(CSRF_STORAGE_KEY);
  } catch {
    // Ignore storage errors in restricted browser privacy modes.
  }
}

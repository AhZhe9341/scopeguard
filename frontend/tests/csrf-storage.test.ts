import { describe, expect, it } from "vitest";
import {
  clearCsrfToken,
  loadCsrfToken,
  saveCsrfToken,
  StorageLike,
} from "../src/lib/csrf-storage";

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

describe("CSRF session storage helper", () => {
  it("persists and reloads a CSRF token across page reloads", () => {
    const storage = createMemoryStorage();
    expect(loadCsrfToken(storage)).toBe("");

    saveCsrfToken("csrf-token-123", storage);
    expect(loadCsrfToken(storage)).toBe("csrf-token-123");
  });

  it("clears the stored token on explicit clear or blank token", () => {
    const storage = createMemoryStorage();
    saveCsrfToken("csrf-token-123", storage);

    clearCsrfToken(storage);
    expect(loadCsrfToken(storage)).toBe("");

    saveCsrfToken("csrf-token-456", storage);
    saveCsrfToken("   ", storage);
    expect(loadCsrfToken(storage)).toBe("");
  });

  it("handles unavailable or throwing browser storage without crashing", () => {
    const throwingStorage: StorageLike = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("SecurityError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };

    expect(() => saveCsrfToken("abc", throwingStorage)).not.toThrow();
    expect(loadCsrfToken(throwingStorage)).toBe("");
    expect(() => clearCsrfToken(throwingStorage)).not.toThrow();
  });
});

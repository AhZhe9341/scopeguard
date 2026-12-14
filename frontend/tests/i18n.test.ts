import { describe, expect, it } from "vitest";
import type { StorageLike } from "../src/lib/csrf-storage";
import { loadLocalePreference, resolveInitialLocale, saveLocalePreference } from "../src/lib/i18n";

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

describe("Workbench i18n locale resolution", () => {
  it("prioritizes explicit stored preference, then profile locale, defaulting to zh-CN", () => {
    expect(resolveInitialLocale("en-US", "zh-CN")).toBe("zh-CN");
    expect(resolveInitialLocale("zh-CN", "en-US")).toBe("en-US");
    expect(resolveInitialLocale("en-GB", null)).toBe("en-US");
    expect(resolveInitialLocale("zh-CN", null)).toBe("zh-CN");
    expect(resolveInitialLocale(null, null)).toBe("zh-CN");
  });

  it("persists and reloads locale preference safely", () => {
    const storage = createMemoryStorage();
    expect(loadLocalePreference(storage)).toBeNull();
    saveLocalePreference("en-US", storage);
    expect(loadLocalePreference(storage)).toBe("en-US");
  });
});

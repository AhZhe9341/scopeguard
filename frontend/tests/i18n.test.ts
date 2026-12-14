import { describe, expect, it } from "vitest";
import type { StorageLike } from "../src/lib/csrf-storage";
import { loadLocalePreference, resolveInitialLocale, saveLocalePreference ,
  getMessages
} from "../src/lib/i18n";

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

describe("Workbench localized helpers", () => {
  it("formats staged document labels and includes pricing explanation in zh-CN and en-US", () => {
    const zh = getMessages("zh-CN");
    const en = getMessages("en-US");

    expect(zh.documents.itemEntryLabel(2)).toContain("2");
    expect(zh.documents.stagedNote).toContain("商机");
    expect(zh.documents.itemTitleLine("SSO 需求")).toContain("SSO 需求");
    expect(zh.quote.pricingRuleNote).toContain("目标红线");

    expect(en.documents.itemEntryLabel(2)).toContain("2");
    expect(en.documents.stagedNote).toContain("opportunity");
    expect(en.documents.itemTitleLine("SSO Brief")).toContain("SSO Brief");
    expect(en.quote.pricingRuleNote).toContain("Step 4");
  });

  it("provides document removal labels and status messages in both locales", () => {
    const zh = getMessages("zh-CN");
    const en = getMessages("en-US");
    expect(zh.documents.removeLabel).toBe("移除");
    expect(zh.documents.removedStatus("rfp.md")).toContain("rfp.md");
    expect(en.documents.removeLabel).toBe("Remove");
    expect(en.documents.removedStatus("rfp.md")).toContain("rfp.md");
  });

  it("documents direct removal in stagedNote for both locales", () => {
    const zh = getMessages("zh-CN");
    const en = getMessages("en-US");
    expect(zh.documents.stagedNote).toContain("移除");
    expect(zh.documents.stagedNote).not.toContain("切换新的商机编号");
    expect(en.documents.stagedNote).toContain("Remove");
    expect(en.documents.stagedNote).not.toContain("switch to a new opportunity code");
  });
});

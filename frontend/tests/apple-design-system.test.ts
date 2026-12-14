import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Apple macOS/iCloud design system tokens", () => {
  it("defines Apple light canvas, surface, radius, shadow, and Apple Blue tokens", () => {
    const css = readFileSync(resolve(__dirname, "../src/app/globals.css"), "utf8");

    expect(css).toContain("--bg-canvas: #f5f5f7;");
    expect(css).toContain("--bg-surface: #ffffff;");
    expect(css).toContain("--bg-subtle: #f2f2f7;");
    expect(css).toContain("--accent-primary: #0071e3;");
    expect(css).toContain("--radius-lg: 18px;");
    expect(css).toContain("--radius-pill: 9999px;");
    expect(css).toContain("--shadow-card:");
    expect(css).toContain("--focus-ring:");
  });

  it("removes legacy teal palette remnants and provides subtle destructive button styling", () => {
    const css = readFileSync(resolve(__dirname, "../src/app/globals.css"), "utf8");

    expect(css.toLowerCase()).not.toContain("#0f4c5c");
    expect(css).not.toContain("rgba(15, 76, 92");
    expect(css).toMatch(/\.sg-btn-danger-subtle\s*\{/);
  });

  it("uses a sticky frosted-glass authenticated topbar with brand mark and sticky scroll offset", () => {
    const css = readFileSync(resolve(__dirname, "../src/app/globals.css"), "utf8");
    const page = readFileSync(resolve(__dirname, "../src/app/page.tsx"), "utf8");

    expect(css).toMatch(/\.sg-topbar\s*\{[^}]*position:\s*sticky/);
    expect(css).toMatch(/\.sg-topbar\s*\{[^}]*backdrop-filter:\s*saturate\(180%\)\s*blur\(20px\)/);
    expect(css).toMatch(/\[id\^="step-"\]\s*\{[^}]*scroll-margin-top:/);
    expect(page).toContain('className="sg-topbar-mark"');
  });
});

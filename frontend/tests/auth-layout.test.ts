import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Apple SignInPanel viewport and hierarchy", () => {
  it("anchors language switcher at top-right, uses semantic h1 brand title, and centers the floating auth card", () => {
    const css = readFileSync(resolve(__dirname, "../src/app/globals.css"), "utf8");
    const page = readFileSync(resolve(__dirname, "../src/app/page.tsx"), "utf8");

    expect(page).toContain('className="sg-auth-topbar"');
    expect(page).toContain('<h1 className="sg-auth-title">');
    expect(page).toContain('className="sg-auth-stage"');
    expect(css).toMatch(/\.sg-auth-topbar\s*\{[^}]*position:\s*absolute/);
    expect(css).toMatch(/\.sg-shell-auth\s*\{[^}]*justify-content:\s*center/);
    expect(css).toMatch(/\.sg-auth-wrap\s+\.sg-actions\s+\.sg-btn\s*\{[^}]*width:\s*100%/);
  });
});

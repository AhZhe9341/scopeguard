import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Apple SignInPanel viewport, password toggle, and API proxy", () => {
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

  it("provides an accessible password visibility toggle and suppresses native reveal duplicates", () => {
    const panel = readFileSync(
      resolve(__dirname, "../src/components/SignInPanel/SignInPanel.tsx"),
      "utf8",
    );
    const css = readFileSync(resolve(__dirname, "../src/app/globals.css"), "utf8");

    expect(panel).toContain('type={showPassword ? "text" : "password"}');
    expect(panel).toContain("aria-pressed={showPassword}");
    expect(panel).toContain("messages.showPassword");
    expect(panel).toContain("messages.hidePassword");
    expect(css).toMatch(/\.sg-password-toggle\s*\{/);
    expect(css).toContain("::-ms-reveal");
  });

  it("rewrites /api/* requests to the backend proxy target in next.config.ts", () => {
    const nextConfig = readFileSync(resolve(__dirname, "../next.config.ts"), "utf8");

    expect(nextConfig).toContain("async rewrites()");
    expect(nextConfig).toContain('source: "/api/:path*"');
    expect(nextConfig).toContain("http://127.0.0.1:8000");
  });
});

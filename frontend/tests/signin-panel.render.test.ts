import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SignInPanel } from "../src/components/SignInPanel/SignInPanel";
import { getMessages } from "../src/lib/i18n";

describe("SignInPanel React rendering", () => {
  it("renders accessible password field and localized labels in en-US", () => {
    const messages = getMessages("en-US").auth;
    const html = renderToStaticMarkup(
      createElement(SignInPanel, {
        email: "admin@scopeguard.local",
        password: "secret-value",
        submitting: false,
        messages,
        onEmailChange: () => undefined,
        onPasswordChange: () => undefined,
        onSubmit: () => undefined,
      }),
    );

    expect(html).toContain('id="login-email"');
    expect(html).toContain('value="admin@scopeguard.local"');
    expect(html).toContain('id="login-password"');
    expect(html).toContain('type="password"');
    expect(html).toContain(`aria-label="${messages.showPassword}"`);
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain(messages.submitIdle);
  });

  it("renders busy submitting state and zh-CN localized labels", () => {
    const messages = getMessages("zh-CN").auth;
    const html = renderToStaticMarkup(
      createElement(SignInPanel, {
        email: "",
        password: "",
        submitting: true,
        messages,
        onEmailChange: () => undefined,
        onPasswordChange: () => undefined,
        onSubmit: () => undefined,
      }),
    );

    expect(html).toContain(messages.heading);
    expect(html).toContain(messages.submitBusy);
    expect(html).toContain(`aria-label="${messages.showPassword}"`);
    expect(html).toContain("disabled");
  });
});

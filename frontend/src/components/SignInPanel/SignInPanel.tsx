import { FormEvent, useState } from "react";
import type { WorkbenchMessages } from "@/lib/i18n";

interface SignInPanelProps {
  email: string;
  password: string;
  submitting: boolean;
  messages: WorkbenchMessages["auth"];
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

export function SignInPanel({
  email,
  password,
  submitting,
  messages,
  onEmailChange,
  onPasswordChange,
  onSubmit,
}: SignInPanelProps) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <section aria-labelledby="signin-heading" className="sg-card sg-auth-wrap">
      <div className="sg-card-header">
        <h2 id="signin-heading" className="sg-card-title">
          {messages.heading}
        </h2>
      </div>
      <p className="sg-hint sg-mb-4">{messages.intro}</p>
      <form onSubmit={onSubmit} className="sg-form">
        <div className="sg-field">
          <label htmlFor="login-email" className="sg-label">
            {messages.emailLabel}
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="username"
            className="sg-input"
            value={email}
            onChange={(e) => onEmailChange(e.target.value)}
            required
          />
        </div>
        <div className="sg-field">
          <label htmlFor="login-password" className="sg-label">
            {messages.passwordLabel}
          </label>
          <div className="sg-password-wrap">
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              className="sg-input sg-password-input"
              value={password}
              onChange={(e) => onPasswordChange(e.target.value)}
              required
            />
            <button
              type="button"
              className="sg-password-toggle"
              aria-label={showPassword ? messages.hidePassword : messages.showPassword}
              aria-pressed={showPassword}
              title={showPassword ? messages.hidePassword : messages.showPassword}
              disabled={submitting}
              onClick={() => setShowPassword((prev) => !prev)}
            >
              {showPassword ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.77 21.77 0 0 1 5.06-6.94" />
                  <path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-3.17 4.49" />
                  <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                  <line x1="1" y1="1" x2="23" y2="23" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </button>
          </div>
        </div>
        <div className="sg-actions">
          <button type="submit" disabled={submitting} className="sg-btn sg-btn-primary">
            {submitting ? messages.submitBusy : messages.submitIdle}
          </button>
        </div>
      </form>
    </section>
  );
}

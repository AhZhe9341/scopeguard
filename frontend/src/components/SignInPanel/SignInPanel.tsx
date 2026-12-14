import { FormEvent } from "react";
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
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            className="sg-input"
            value={password}
            onChange={(e) => onPasswordChange(e.target.value)}
            required
          />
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

import { FormEvent } from "react";

interface SignInPanelProps {
  email: string;
  password: string;
  busy: boolean;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

export function SignInPanel({
  email,
  password,
  busy,
  onEmailChange,
  onPasswordChange,
  onSubmit,
}: SignInPanelProps) {
  return (
    <section aria-labelledby="signin-heading" className="sg-card sg-auth-wrap">
      <div className="sg-card-header">
        <h2 id="signin-heading" className="sg-card-title">
          Sign In
        </h2>
      </div>
      <p className="sg-hint" style={{ marginBottom: "1rem" }}>
        Authenticate with your ScopeGuard workbench account to manage scope, quotes, and approvals.
      </p>
      <form onSubmit={onSubmit} className="sg-form">
        <div className="sg-field">
          <label htmlFor="login-email" className="sg-label">
            Email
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
            Password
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
          <button type="submit" disabled={busy} className="sg-btn sg-btn-primary">
            {busy ? "Signing in..." : "Sign In"}
          </button>
        </div>
      </form>
    </section>
  );
}

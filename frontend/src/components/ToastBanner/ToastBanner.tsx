interface ToastBannerProps {
  statusMessage: string | null;
  errorMessage: string | null;
  dismissLabel: string;
  onDismissStatus: () => void;
  onDismissError: () => void;
}

export function ToastBanner({
  statusMessage,
  errorMessage,
  dismissLabel,
  onDismissStatus,
  onDismissError,
}: ToastBannerProps) {
  if (!statusMessage && !errorMessage) {
    return null;
  }

  return (
    <div className="sg-toast-stack">
      {errorMessage && (
        <div role="alert" className="sg-toast sg-alert-danger">
          <span className="sg-toast-text">{errorMessage}</span>
          <button
            type="button"
            onClick={onDismissError}
            aria-label={dismissLabel}
            className="sg-toast-close"
          >
            {"×"}
          </button>
        </div>
      )}
      {statusMessage && (
        <div role="status" className="sg-toast sg-alert-success">
          <span className="sg-toast-text">{statusMessage}</span>
          <button
            type="button"
            onClick={onDismissStatus}
            aria-label={dismissLabel}
            className="sg-toast-close"
          >
            {"×"}
          </button>
        </div>
      )}
    </div>
  );
}

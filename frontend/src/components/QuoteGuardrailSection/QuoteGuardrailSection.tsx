import { QuoteDraft, ScopeAssessment } from "@/lib/governance-api";
import { formatCurrencyAmount } from "@/lib/governance-workflow";

interface QuoteGuardrailSectionProps {
  discountPct: string;
  targetMarginPct: string;
  latestAssessment: ScopeAssessment | null;
  quoteDraft: QuoteDraft | null;
  busy: boolean;
  onDiscountChange: (value: string) => void;
  onTargetMarginChange: (value: string) => void;
  onCalculate: () => void;
}

export function QuoteGuardrailSection({
  discountPct,
  targetMarginPct,
  latestAssessment,
  quoteDraft,
  busy,
  onDiscountChange,
  onTargetMarginChange,
  onCalculate,
}: QuoteGuardrailSectionProps) {
  const activeBaseCost = latestAssessment ? latestAssessment.estimated_base_cost : "5000.00";

  return (
    <section aria-labelledby="quote-guardrail-heading" className="sg-card">
      <div className="sg-card-header">
        <h2 id="quote-guardrail-heading" className="sg-card-title">
          3. Quote &amp; Margin Guardrail
        </h2>
        {quoteDraft && (
          <span
            className={
              quoteDraft.requires_approval
                ? "sg-badge sg-badge-warning"
                : "sg-badge sg-badge-success"
            }
          >
            {quoteDraft.requires_approval ? "Approval Required" : "Within Guardrail"}
          </span>
        )}
      </div>

      <p className="sg-hint sg-tabular" style={{ marginBottom: "0.75rem" }}>
        Base cost input: <strong>{formatCurrencyAmount(activeBaseCost, "USD")}</strong>{" "}
        {latestAssessment ? "(from latest scope evaluation)" : "(default baseline)"}
      </p>

      <div className="sg-form">
        <div className="sg-form-row">
          <div className="sg-field">
            <label htmlFor="quote-discount" className="sg-label">
              Discount %
            </label>
            <input
              id="quote-discount"
              type="text"
              inputMode="decimal"
              className="sg-input sg-tabular"
              value={discountPct}
              onChange={(e) => onDiscountChange(e.target.value)}
            />
          </div>

          <div className="sg-field">
            <label htmlFor="quote-target-margin" className="sg-label">
              Target Margin %
            </label>
            <input
              id="quote-target-margin"
              type="text"
              inputMode="decimal"
              className="sg-input sg-tabular"
              value={targetMarginPct}
              onChange={(e) => onTargetMarginChange(e.target.value)}
            />
          </div>
        </div>

        <div className="sg-actions">
          <button
            type="button"
            disabled={busy}
            onClick={onCalculate}
            className="sg-btn sg-btn-primary"
          >
            {busy ? "Calculating..." : "Calculate Quote"}
          </button>
        </div>
      </div>

      {quoteDraft && (
        <div className="sg-result-panel sg-tabular" aria-live="polite">
          <dl className="sg-metric-grid">
            <div>
              <dt>Status</dt>
              <dd>{quoteDraft.status}</dd>
            </div>
            <div>
              <dt>Quoted Total</dt>
              <dd>{formatCurrencyAmount(quoteDraft.quoted_total, quoteDraft.currency)}</dd>
            </div>
            <div>
              <dt>Projected Margin</dt>
              <dd>{quoteDraft.margin_pct}%</dd>
            </div>
            <div>
              <dt>Approval Gate</dt>
              <dd>{quoteDraft.requires_approval ? "Escalation Required" : "Auto-Cleared"}</dd>
            </div>
          </dl>
        </div>
      )}
    </section>
  );
}

import type { QuoteDraft, ScopeAssessment } from "@/lib/governance-api";
import { formatCurrencyAmount, getQuoteApprovalPresentation } from "@/lib/governance-workflow";
import type { WorkbenchMessages } from "@/lib/i18n";
import { computeMarginComparison } from "@/lib/workbench-guidance";

interface QuoteGuardrailSectionProps {
  discountPct: string;
  targetMarginPct: string;
  latestAssessment: ScopeAssessment | null;
  quoteDraft: QuoteDraft | null;
  calculating: boolean;
  anyBusy: boolean;
  recommended: boolean;
  messages: WorkbenchMessages["quote"];
  onDiscountChange: (value: string) => void;
  onTargetMarginChange: (value: string) => void;
  onJumpToScope: () => void;
  onCalculate: () => void;
}

function getPresentationKey(
  quoteDraft: QuoteDraft,
): "APPROVED" | "REJECTED" | "REQUIRED" | "CLEARED" {
  const normalizedStatus = quoteDraft.status.trim().toUpperCase();
  if (normalizedStatus === "APPROVED") return "APPROVED";
  if (normalizedStatus === "REJECTED") return "REJECTED";
  return quoteDraft.requires_approval ? "REQUIRED" : "CLEARED";
}

export function QuoteGuardrailSection({
  discountPct,
  targetMarginPct,
  latestAssessment,
  quoteDraft,
  calculating,
  anyBusy,
  recommended,
  messages,
  onDiscountChange,
  onTargetMarginChange,
  onJumpToScope,
  onCalculate,
}: QuoteGuardrailSectionProps) {
  const activeBaseCost = latestAssessment ? latestAssessment.estimated_base_cost : "5000.00";
  const approvalPresentation = quoteDraft ? getQuoteApprovalPresentation(quoteDraft) : null;
  const presentationKey = quoteDraft ? getPresentationKey(quoteDraft) : null;
  const marginComparison = quoteDraft
    ? computeMarginComparison(quoteDraft.margin_pct, targetMarginPct)
    : null;

  return (
    <section
      id="step-quote"
      tabIndex={-1}
      aria-labelledby="quote-guardrail-heading"
      className={recommended ? "sg-card sg-card-recommended" : "sg-card"}
    >
      <div className="sg-card-header">
        <h2 id="quote-guardrail-heading" className="sg-card-title">
          {messages.heading}
        </h2>
        {approvalPresentation && presentationKey && (
          <span className={`sg-badge sg-badge-${approvalPresentation.badgeTone}`}>
            {messages.badgeLabels[presentationKey]}
          </span>
        )}
      </div>

      <p className="sg-hint sg-tabular sg-mb-1">
        {messages.baseCostPrefix}
        <strong>{formatCurrencyAmount(activeBaseCost, "USD")}</strong>{" "}
        ({latestAssessment ? messages.baseCostFromScope : messages.baseCostDefault})
      </p>
      <p className="sg-hint sg-mb-3">{messages.pricingRuleNote}</p>

      {!latestAssessment && (
        <div role="note" className="sg-callout sg-callout-warning sg-mb-3">
          <span>{messages.missingScopeCallout}</span>
          <button
            type="button"
            onClick={onJumpToScope}
            className="sg-btn sg-btn-secondary sg-btn-sm"
          >
            {messages.jumpToScope}
          </button>
        </div>
      )}

      <div className="sg-form">
        <div className="sg-form-row">
          <div className="sg-field">
            <label htmlFor="quote-discount" className="sg-label">
              {messages.discountLabel}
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
              {messages.targetMarginLabel}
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
            disabled={anyBusy}
            onClick={onCalculate}
            className={recommended ? "sg-btn sg-btn-primary" : "sg-btn sg-btn-secondary"}
          >
            {calculating ? messages.calculateBusy : messages.calculateIdle}
          </button>
        </div>
      </div>

      {quoteDraft && presentationKey && marginComparison && (
        <div className="sg-result-panel sg-tabular" aria-live="polite">
          <dl className="sg-metric-grid">
            <div>
              <dt>{messages.statusLabel}</dt>
              <dd>{quoteDraft.status}</dd>
            </div>
            <div>
              <dt>{messages.quotedTotalLabel}</dt>
              <dd>{formatCurrencyAmount(quoteDraft.quoted_total, quoteDraft.currency)}</dd>
            </div>
            <div>
              <dt>{messages.projectedMarginLabel}</dt>
              <dd>{quoteDraft.margin_pct}%</dd>
            </div>
            <div>
              <dt>{messages.approvalGateLabel}</dt>
              <dd>{messages.gateLabels[presentationKey]}</dd>
            </div>
          </dl>

          <div className="sg-gauge">
            <div className="sg-gauge-header">
              <span className="sg-gauge-title">{messages.gaugeHeading}</span>
              <span
                className={
                  marginComparison.meetsTarget
                    ? "sg-badge sg-badge-success"
                    : "sg-badge sg-badge-warning"
                }
              >
                {marginComparison.meetsTarget
                  ? messages.gaugeAbove(Math.abs(marginComparison.deltaPct).toFixed(2))
                  : messages.gaugeBelow(marginComparison.deltaPct.toFixed(2))}
              </span>
            </div>
            <div className="sg-gauge-track" aria-hidden="true">
              <div
                className={
                  marginComparison.meetsTarget
                    ? "sg-gauge-fill sg-gauge-fill-ok"
                    : "sg-gauge-fill sg-gauge-fill-warn"
                }
                style={{ width: `${marginComparison.actualPositionPct}%` }}
              />
              <div
                className="sg-gauge-threshold"
                style={{ left: `${marginComparison.targetPositionPct}%` }}
              />
            </div>
            <div className="sg-gauge-legend">
              <span>{messages.gaugeActual(quoteDraft.margin_pct)}</span>
              <span>{messages.gaugeTarget(targetMarginPct)}</span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

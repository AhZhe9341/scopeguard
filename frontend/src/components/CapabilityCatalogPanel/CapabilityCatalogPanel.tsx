import { CapabilityItem } from "@/lib/governance-api";
import { formatCurrencyAmount } from "@/lib/governance-workflow";

interface CapabilityCatalogPanelProps {
  capabilities: CapabilityItem[];
  totalCount: number;
  categoryFilter: string;
  onCategoryFilterChange: (value: string) => void;
}

export function CapabilityCatalogPanel({
  capabilities,
  totalCount,
  categoryFilter,
  onCategoryFilterChange,
}: CapabilityCatalogPanelProps) {
  return (
    <section aria-labelledby="capability-catalog-heading" className="sg-card">
      <div className="sg-card-header">
        <h2 id="capability-catalog-heading" className="sg-card-title">
          Capability Catalog
        </h2>
        <span className="sg-badge sg-tabular">
          {capabilities.length} / {totalCount}
        </span>
      </div>

      <div className="sg-field" style={{ marginBottom: "1rem" }}>
        <label htmlFor="capability-category-filter" className="sg-label">
          Category Filter
        </label>
        <div className="sg-input-row">
          <input
            id="capability-category-filter"
            type="search"
            className="sg-input"
            placeholder="e.g. SECURITY, DATA"
            value={categoryFilter}
            onChange={(e) => onCategoryFilterChange(e.target.value)}
          />
          {categoryFilter.trim() !== "" && (
            <button
              type="button"
              onClick={() => onCategoryFilterChange("")}
              className="sg-btn sg-btn-secondary sg-btn-sm"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {capabilities.length === 0 ? (
        <p role="status" className="sg-empty">
          No capabilities match &ldquo;{categoryFilter}&rdquo;.
        </p>
      ) : (
        <ul className="sg-list">
          {capabilities.map((cap) => (
            <li key={cap.id} className="sg-list-item">
              <div className="sg-item-row">
                <span className="sg-item-title sg-mono">{cap.code}</span>
                <span className="sg-badge">{cap.category}</span>
              </div>
              <div className="sg-item-meta">{cap.name}</div>
              <div className="sg-item-meta sg-tabular">
                {cap.base_effort_days}d {"\u00b7"} {formatCurrencyAmount(cap.unit_daily_rate, "USD")}/d
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

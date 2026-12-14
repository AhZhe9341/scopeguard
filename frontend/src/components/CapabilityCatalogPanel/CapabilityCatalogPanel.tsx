import type { CapabilityItem } from "@/lib/governance-api";
import { formatCurrencyAmount } from "@/lib/governance-workflow";
import type { WorkbenchMessages } from "@/lib/i18n";

interface CapabilityCatalogPanelProps {
  capabilities: CapabilityItem[];
  categories: string[];
  totalCount: number;
  categoryFilter: string;
  messages: WorkbenchMessages["catalog"];
  onCategoryFilterChange: (value: string) => void;
}

export function CapabilityCatalogPanel({
  capabilities,
  categories,
  totalCount,
  categoryFilter,
  messages,
  onCategoryFilterChange,
}: CapabilityCatalogPanelProps) {
  const normalizedFilter = categoryFilter.trim().toUpperCase();

  return (
    <details className="sg-card sg-collapsible">
      <summary className="sg-collapsible-summary">
        <div className="sg-collapsible-title-wrap">
          <h2 id="capability-catalog-heading" className="sg-card-title">
            {messages.heading}
          </h2>
          <span className="sg-hint">{messages.expandHint}</span>
        </div>
        <span className="sg-badge sg-tabular">
          {capabilities.length} / {totalCount}
        </span>
      </summary>

      <div className="sg-collapsible-body">
        {categories.length > 0 && (
          <div className="sg-chip-group sg-mb-3" role="group" aria-label={messages.filterLabel}>
            <button
              type="button"
              aria-pressed={normalizedFilter === ""}
              onClick={() => onCategoryFilterChange("")}
              className={normalizedFilter === "" ? "sg-chip sg-chip-active" : "sg-chip"}
            >
              {messages.allCategories}
            </button>
            {categories.map((cat) => {
              const active = normalizedFilter === cat.toUpperCase();
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onCategoryFilterChange(active ? "" : cat)}
                  className={active ? "sg-chip sg-chip-active" : "sg-chip"}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        )}

        <div className="sg-field sg-mb-4">
          <label htmlFor="capability-category-filter" className="sg-label">
            {messages.filterLabel}
          </label>
          <div className="sg-input-row">
            <input
              id="capability-category-filter"
              type="search"
              className="sg-input"
              placeholder={messages.filterPlaceholder}
              value={categoryFilter}
              onChange={(e) => onCategoryFilterChange(e.target.value)}
            />
            {categoryFilter.trim() !== "" && (
              <button
                type="button"
                onClick={() => onCategoryFilterChange("")}
                className="sg-btn sg-btn-secondary sg-btn-sm"
              >
                {messages.clear}
              </button>
            )}
          </div>
        </div>

        {capabilities.length === 0 ? (
          <p role="status" className="sg-empty">
            {messages.emptyFilter(categoryFilter)}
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
                  {cap.base_effort_days}
                  {messages.effortUnit} {"\u00b7"}{" "}
                  {formatCurrencyAmount(cap.unit_daily_rate, "USD")}/{messages.effortUnit}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

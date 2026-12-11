import { FormEvent } from "react";
import { DocumentItem } from "@/lib/governance-api";

interface DocumentIngestionSectionProps {
  opportunityCode: string;
  docTitle: string;
  docFilename: string;
  docMimeType: string;
  docContentText: string;
  documents: DocumentItem[];
  busy: boolean;
  onDocTitleChange: (value: string) => void;
  onDocFilenameChange: (value: string) => void;
  onDocMimeTypeChange: (value: string) => void;
  onDocContentTextChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  getDownloadUrl: (docId: string) => string;
}

function formatBytes(byteSize: number): string {
  if (byteSize < 1024) return `${byteSize} B`;
  return `${(byteSize / 1024).toFixed(1)} KB`;
}

export function DocumentIngestionSection({
  opportunityCode,
  docTitle,
  docFilename,
  docMimeType,
  docContentText,
  documents,
  busy,
  onDocTitleChange,
  onDocFilenameChange,
  onDocMimeTypeChange,
  onDocContentTextChange,
  onSubmit,
  getDownloadUrl,
}: DocumentIngestionSectionProps) {
  return (
    <section aria-labelledby="documents-heading" className="sg-card">
      <div className="sg-card-header">
        <h2 id="documents-heading" className="sg-card-title">
          1. RFP &amp; Scope Documents
        </h2>
        <span className="sg-badge sg-tabular">{documents.length} uploaded</span>
      </div>

      <form onSubmit={onSubmit} className="sg-form">
        <h3 className="sg-section-subtitle">Upload RFP / Scope Document</h3>

        <div className="sg-form-row">
          <div className="sg-field">
            <label htmlFor="doc-title" className="sg-label">
              Document Title
            </label>
            <input
              id="doc-title"
              type="text"
              className="sg-input"
              value={docTitle}
              onChange={(e) => onDocTitleChange(e.target.value)}
              required
            />
          </div>

          <div className="sg-field">
            <label htmlFor="doc-filename" className="sg-label">
              Filename
            </label>
            <input
              id="doc-filename"
              type="text"
              className="sg-input sg-mono"
              value={docFilename}
              onChange={(e) => onDocFilenameChange(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="sg-field">
          <label htmlFor="doc-mime-type" className="sg-label">
            MIME Type
          </label>
          <input
            id="doc-mime-type"
            type="text"
            className="sg-input sg-mono"
            value={docMimeType}
            onChange={(e) => onDocMimeTypeChange(e.target.value)}
          />
        </div>

        <div className="sg-field">
          <label htmlFor="doc-content" className="sg-label">
            Document Content
          </label>
          <textarea
            id="doc-content"
            rows={3}
            className="sg-textarea"
            value={docContentText}
            onChange={(e) => onDocContentTextChange(e.target.value)}
            required
          />
        </div>

        <div className="sg-actions">
          <button type="submit" disabled={busy} className="sg-btn sg-btn-secondary">
            {busy ? "Uploading..." : "Stage & Upload Document"}
          </button>
        </div>
      </form>

      <hr className="sg-divider" />

      <h3 className="sg-section-subtitle">Staged Documents</h3>
      {documents.length === 0 ? (
        <p role="status" className="sg-empty">
          No documents uploaded for {opportunityCode} yet. Stage an RFP brief above to link it to
          scope analysis.
        </p>
      ) : (
        <ul className="sg-list">
          {documents.map((doc) => (
            <li key={doc.id} className="sg-list-item">
              <div className="sg-item-row">
                <div>
                  <span className="sg-item-title sg-mono">{doc.filename}</span>
                  <div className="sg-item-meta sg-tabular">
                    {formatBytes(doc.byte_size)}
                  </div>
                </div>
                <div className="sg-actions">
                  <span className="sg-badge">{doc.status}</span>
                  <a href={getDownloadUrl(doc.id)} className="sg-btn sg-btn-secondary sg-btn-sm">
                    Download
                  </a>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

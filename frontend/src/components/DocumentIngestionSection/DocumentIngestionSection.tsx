import { ChangeEvent, DragEvent, FormEvent, useRef, useState } from "react";
import type { DocumentItem } from "@/lib/governance-api";
import type { WorkbenchMessages } from "@/lib/i18n";
import { inferFilenameFromTitle, inferMimeTypeFromFilename } from "@/lib/workbench-guidance";

interface DocumentIngestionSectionProps {
  opportunityCode: string;
  docTitle: string;
  docFilename: string;
  docMimeType: string;
  docContentText: string;
  documents: DocumentItem[];
  uploading: boolean;
  removingDocId: string | null;
  anyBusy: boolean;
  recommended: boolean;
  messages: WorkbenchMessages["documents"];
  onDocTitleChange: (value: string) => void;
  onDocFilenameChange: (value: string) => void;
  onDocMimeTypeChange: (value: string) => void;
  onDocContentTextChange: (value: string) => void;
  onLoadLocalFile: (payload: {
    title: string;
    filename: string;
    mimeType: string;
    contentText: string;
  }) => void;
  onLocalFileError: (message: string) => void;
  onFillSample: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onRemoveDocument: (doc: DocumentItem) => void;
  getDownloadUrl: (docId: string) => string;
}

function formatBytes(byteSize: number): string {
  if (byteSize < 1024) return `${byteSize} B`;
  return `${(byteSize / 1024).toFixed(1)} KB`;
}

function titleFromFilename(filename: string): string {
  const withoutExt = filename.replace(/\.[^.]+$/, "");
  const cleaned = withoutExt.replace(/[-_]+/g, " ").trim();
  return cleaned || filename;
}

export function DocumentIngestionSection({
  opportunityCode,
  docTitle,
  docFilename,
  docMimeType,
  docContentText,
  documents,
  uploading,
  removingDocId,
  anyBusy,
  recommended,
  messages,
  onDocTitleChange,
  onDocFilenameChange,
  onDocMimeTypeChange,
  onDocContentTextChange,
  onLoadLocalFile,
  onLocalFileError,
  onFillSample,
  onSubmit,
  onRemoveDocument,
  getDownloadUrl,
}: DocumentIngestionSectionProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  async function readFile(file: File) {
    try {
      const text = await file.text();
      const filename = file.name.trim() || inferFilenameFromTitle(docTitle);
      onLoadLocalFile({
        title: titleFromFilename(filename),
        filename,
        mimeType: file.type || inferMimeTypeFromFilename(filename),
        contentText: text,
      });
    } catch {
      onLocalFileError(messages.fileReadError);
    }
  }

  async function handleFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) {
      await readFile(file);
    }
    event.target.value = "";
  }

  async function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      await readFile(file);
    }
  }

  return (
    <section
      id="step-documents"
      tabIndex={-1}
      aria-labelledby="documents-heading"
      className={recommended ? "sg-card sg-card-recommended" : "sg-card"}
    >
      <div className="sg-card-header">
        <h2 id="documents-heading" className="sg-card-title">
          {messages.heading}
        </h2>
        <span className="sg-badge sg-tabular">{messages.countBadge(documents.length)}</span>
      </div>

      <p className="sg-hint sg-mb-3">{messages.helperIntro}</p>

      <div
        className={dragging ? "sg-dropzone sg-dropzone-active" : "sg-dropzone"}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".md,.markdown,.txt,.csv,.json,.xml,.html,text/*"
          onChange={handleFileInputChange}
          className="sg-sr-only"
          tabIndex={-1}
          aria-hidden="true"
        />
        <p className="sg-dropzone-title">{messages.dropzoneTitle}</p>
        <p className="sg-hint">{messages.dropzoneHint}</p>
        <div className="sg-actions sg-mt-2">
          <button
            type="button"
            disabled={anyBusy}
            onClick={() => fileInputRef.current?.click()}
            className="sg-btn sg-btn-secondary sg-btn-sm"
          >
            {messages.chooseFile}
          </button>
          <button
            type="button"
            disabled={anyBusy}
            onClick={onFillSample}
            className="sg-btn sg-btn-secondary sg-btn-sm"
          >
            {messages.fillSample}
          </button>
        </div>
      </div>

      <form onSubmit={onSubmit} className="sg-form sg-mt-4">
        <div className="sg-field">
          <label htmlFor="doc-title" className="sg-label">
            {messages.titleLabel}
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
          <label htmlFor="doc-content" className="sg-label">
            {messages.contentLabel}
          </label>
          <textarea
            id="doc-content"
            rows={4}
            className="sg-textarea"
            placeholder={messages.contentPlaceholder}
            value={docContentText}
            onChange={(e) => onDocContentTextChange(e.target.value)}
            required
          />
        </div>

        <details className="sg-details">
          <summary className="sg-details-summary">{messages.advancedSummary}</summary>
          <div className="sg-form-row sg-mt-3">
            <div className="sg-field">
              <label htmlFor="doc-filename" className="sg-label">
                {messages.filenameLabel}
              </label>
              <input
                id="doc-filename"
                type="text"
                className="sg-input sg-mono"
                value={docFilename}
                onChange={(e) => {
                  const nextName = e.target.value;
                  onDocFilenameChange(nextName);
                  onDocMimeTypeChange(inferMimeTypeFromFilename(nextName));
                }}
                required
              />
            </div>

            <div className="sg-field">
              <label htmlFor="doc-mime-type" className="sg-label">
                {messages.mimeLabel}
              </label>
              <input
                id="doc-mime-type"
                type="text"
                className="sg-input sg-mono"
                value={docMimeType}
                onChange={(e) => onDocMimeTypeChange(e.target.value)}
              />
            </div>
          </div>
        </details>

        <div className="sg-actions">
          <button
            type="submit"
            disabled={anyBusy}
            className={recommended ? "sg-btn sg-btn-primary" : "sg-btn sg-btn-secondary"}
          >
            {uploading ? messages.submitBusy : messages.submitIdle}
          </button>
        </div>
      </form>

      <hr className="sg-divider" />

      <h3 className="sg-section-subtitle">{messages.stagedHeading}</h3>
      <p className="sg-hint sg-mb-3">{messages.stagedNote}</p>
      {documents.length === 0 ? (
        <p role="status" className="sg-empty">
          {messages.emptyState(opportunityCode)}
        </p>
      ) : (
        <ul className="sg-list">
          {documents.map((doc, index) => {
            const trimmedTitle = doc.title?.trim() ?? "";
            const showTitle = trimmedTitle.length > 0 && trimmedTitle !== doc.filename;
            return (
              <li key={doc.id} className="sg-list-item">
                <div className="sg-item-row">
                  <div>
                    <div className="sg-item-title-row">
                      <span className="sg-item-title sg-mono">{doc.filename}</span>
                      <span className="sg-item-seq sg-tabular">
                        {messages.itemEntryLabel(index + 1)}
                      </span>
                    </div>
                    {showTitle && (
                      <div className="sg-item-meta">{messages.itemTitleLine(trimmedTitle)}</div>
                    )}
                    <div className="sg-item-meta sg-tabular">{formatBytes(doc.byte_size)}</div>
                  </div>
                  <div className="sg-actions">
                    <span className="sg-badge">{doc.status}</span>
                    <a
                      href={getDownloadUrl(doc.id)}
                      className="sg-btn sg-btn-secondary sg-btn-sm"
                    >
                      {messages.download}
                    </a>
                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={() => onRemoveDocument(doc)}
                      className="sg-btn sg-btn-danger-subtle sg-btn-sm"
                    >
                      {removingDocId === doc.id ? messages.removingLabel : messages.removeLabel}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

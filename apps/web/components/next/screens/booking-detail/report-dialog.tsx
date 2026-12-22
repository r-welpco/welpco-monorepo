"use client";

import { errorText } from "@/lib/api/error-text";
import { useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { FileText, Loader2, Paperclip, ShieldAlert, X } from "lucide-react";
import type { DisputeFormCategory, DisputeFormLabels, EvidenceUploadLabels } from "@welpco/ui";

import { Btn, Callout, Input, Textarea } from "@/components/next/ui";
import { Dialog } from "@/components/next/ui/dialog";

// Same limits the server enforces (create-dispute DTO).
const SUBJECT_MIN = 5;
const SUBJECT_MAX = 255;
const DESCRIPTION_MAX = 5000;
const MAX_FILES = 5;
const MAX_FILE_MB = 10;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];
const CATEGORIES: DisputeFormCategory[] = ["no_show", "quality", "overcharge", "safety", "other"];

export interface ReportValues {
  subject: string;
  category: DisputeFormCategory;
  description: string;
  evidence: Array<{ type: "file"; key: string }>;
}

export interface EvidenceRow {
  id: string;
  name: string;
  size: number;
  status: "uploading" | "uploaded" | "error";
  key?: string;
  error?: string;
}

function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Optional attachments: each file uploads as soon as it is picked. */
export function EvidencePicker({
  rows,
  setRows,
  upload,
  labels,
  disabled,
}: {
  rows: EvidenceRow[];
  setRows: (update: (rows: EvidenceRow[]) => EvidenceRow[]) => void;
  upload: (file: File) => Promise<{ key: string }>;
  labels: EvidenceUploadLabels;
  disabled: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const full = rows.length >= MAX_FILES;

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (picked.length === 0) return;
    setError(null);
    if (rows.length + picked.length > MAX_FILES) {
      setError(labels.maxFilesError(MAX_FILES));
      return;
    }
    const oversized = picked.find((file) => file.size > MAX_FILE_MB * 1024 * 1024);
    if (oversized) {
      setError(labels.oversizedError(MAX_FILE_MB, oversized.name, fileSize(oversized.size)));
      return;
    }
    const added = picked.map((file, index) => ({
      id: `${Date.now()}-${index}-${file.name}`,
      name: file.name,
      size: file.size,
      status: "uploading" as const,
    }));
    setRows((current) => [...current, ...added]);
    await Promise.all(
      picked.map(async (file, index) => {
        const id = added[index]!.id;
        try {
          const { key } = await upload(file);
          setRows((current) => current.map((row) => (row.id === id ? { ...row, status: "uploaded", key } : row)));
        } catch (err) {
          const message = errorText(err, labels.uploadFailed);
          setRows((current) =>
            current.map((row) => (row.id === id ? { ...row, status: "error", error: message } : row)),
          );
        }
      }),
    );
  }

  return (
    <div className="nx-evidence">
      <div className="nx-col" style={{ gap: 4 }}>
        <span className="nx-label">{labels.title}</span>
        <span className="nx-hint">{labels.description(MAX_FILES, MAX_FILE_MB)}</span>
      </div>
      {error ? (
        <Callout tone="red" role="alert">
          {error}
        </Callout>
      ) : null}
      {rows.length > 0 ? (
        <ul className="nx-evidence-list">
          {rows.map((row) => (
            <li key={row.id} className="nx-evidence-row" data-status={row.status}>
              <span className="nx-evidence-icon" aria-hidden>
                {row.status === "uploading" ? <Loader2 size={18} className="nx-spin" /> : <FileText size={18} />}
              </span>
              <span className="nx-evidence-text">
                <span className="nx-evidence-name">{row.name}</span>
                <span className="nx-small" role={row.status === "error" ? "alert" : undefined}>
                  {row.status === "uploading"
                    ? labels.uploading
                    : row.status === "error"
                      ? (row.error ?? labels.uploadFailed)
                      : `${labels.attached} · ${fileSize(row.size)}`}
                </span>
              </span>
              <button
                type="button"
                className="nx-icon-btn"
                aria-label={labels.removeAria(row.name)}
                disabled={disabled}
                onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))}
              >
                <X size={18} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        accept={ACCEPTED_TYPES.join(",")}
        onChange={(event) => void pick(event)}
      />
      <div>
        <Btn variant="secondary" size="sm" disabled={disabled || full} onClick={() => inputRef.current?.click()}>
          <Paperclip size={16} aria-hidden />
          {full ? labels.limitReached(rows.length, MAX_FILES) : labels.attach(rows.length, MAX_FILES)}
        </Btn>
      </div>
    </div>
  );
}

function ReportForm({
  formId,
  labels,
  categoryLabels,
  pending,
  error,
  uploadEvidence,
  onSubmit,
}: {
  formId: string;
  labels: DisputeFormLabels;
  categoryLabels: Record<DisputeFormCategory, string>;
  pending: boolean;
  error?: string;
  uploadEvidence?: (file: File) => Promise<{ key: string }>;
  onSubmit: (values: ReportValues) => void | Promise<void>;
}) {
  const subjectId = useId();
  const categoryId = useId();
  const descriptionId = useId();
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<DisputeFormCategory>("no_show");
  const [description, setDescription] = useState("");
  const [rows, setRows] = useState<EvidenceRow[]>([]);
  const [tried, setTried] = useState(false);

  const subjectError =
    subject.length < SUBJECT_MIN
      ? labels.validation.subjectMin
      : subject.length > SUBJECT_MAX
        ? labels.validation.subjectMax(SUBJECT_MAX)
        : null;
  const descriptionError =
    description.length > DESCRIPTION_MAX ? labels.validation.descriptionMax(DESCRIPTION_MAX) : null;
  const uploading = rows.some((row) => row.status === "uploading");

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (subjectError || descriptionError || pending || uploading) return;
    void onSubmit({
      subject,
      category,
      description,
      evidence: rows.flatMap((row) =>
        row.status === "uploaded" && row.key ? [{ type: "file" as const, key: row.key }] : [],
      ),
    });
  }

  return (
    <form id={formId} className="nx-col nx-gap-4" onSubmit={submit} noValidate>
      {error ? (
        <Callout tone="red" role="alert">
          {error}
        </Callout>
      ) : null}

      <fieldset className="nx-field nx-fieldset" disabled={pending}>
        <legend id={categoryId} className="nx-label">
          {labels.categoryLabel}
        </legend>
        <div className="nx-choices">
          {CATEGORIES.map((value) => (
            <label key={value} className="nx-choice">
              <input
                type="radio"
                name={categoryId}
                value={value}
                checked={category === value}
                onChange={() => setCategory(value)}
              />
              <span>{categoryLabels[value]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {category === "safety" ? (
        <div className="nx-callout nx-callout-red nx-report-safety" role="note">
          <ShieldAlert size={20} aria-hidden />
          <span>
            <span className="nx-strong">{labels.safetyBold}</span> {labels.safetyRest}
          </span>
        </div>
      ) : null}

      <div className="nx-field">
        <label htmlFor={subjectId} className="nx-label">
          {labels.subjectLabel}
          <span className="nx-dialog-required" aria-hidden>
            {" "}
            *
          </span>
        </label>
        <Input
          id={subjectId}
          value={subject}
          maxLength={SUBJECT_MAX}
          placeholder={labels.subjectPlaceholder}
          disabled={pending}
          aria-required="true"
          aria-invalid={tried && subjectError ? true : undefined}
          aria-describedby={tried && subjectError ? `${subjectId}-error` : undefined}
          onChange={(event) => setSubject(event.target.value)}
        />
        {tried && subjectError ? (
          <span id={`${subjectId}-error`} className="nx-error" role="alert">
            {subjectError}
          </span>
        ) : null}
      </div>

      <div className="nx-field">
        <label htmlFor={descriptionId} className="nx-label">
          {labels.descriptionLabel}
        </label>
        <Textarea
          id={descriptionId}
          rows={5}
          value={description}
          maxLength={DESCRIPTION_MAX}
          placeholder={labels.descriptionPlaceholder}
          disabled={pending}
          aria-invalid={descriptionError ? true : undefined}
          onChange={(event) => setDescription(event.target.value)}
        />
        {descriptionError ? (
          <span className="nx-error" role="alert">
            {descriptionError}
          </span>
        ) : null}
      </div>

      {uploadEvidence ? (
        <EvidencePicker
          rows={rows}
          setRows={setRows}
          upload={uploadEvidence}
          labels={labels.evidence}
          disabled={pending}
        />
      ) : null}
    </form>
  );
}

/** Report a problem with a booking: what kind, a short summary, details and files. */
export function ReportDialog({
  open,
  onClose,
  title,
  description,
  labels,
  categoryLabels,
  cancelLabel,
  pending,
  error,
  uploadEvidence,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  labels: DisputeFormLabels;
  categoryLabels: Record<DisputeFormCategory, string>;
  cancelLabel: string;
  pending: boolean;
  error?: string;
  uploadEvidence?: (file: File) => Promise<{ key: string }>;
  onSubmit: (values: ReportValues) => void | Promise<void>;
}) {
  const formId = useId();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={title}
      description={description}
      busy={pending}
      footer={
        <>
          <Btn variant="secondary" disabled={pending} onClick={onClose}>
            {cancelLabel}
          </Btn>
          <Btn type="submit" form={formId} loading={pending}>
            {labels.submit}
          </Btn>
        </>
      }
    >
      <ReportForm
        formId={formId}
        labels={labels}
        categoryLabels={categoryLabels}
        pending={pending}
        error={error}
        uploadEvidence={uploadEvidence}
        onSubmit={onSubmit}
      />
    </Dialog>
  );
}

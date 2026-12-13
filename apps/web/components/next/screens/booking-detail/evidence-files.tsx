"use client";

import { Download, Paperclip } from "lucide-react";
import { useTranslations } from "next-intl";
import { useWelperBookingDetailLabels } from "@/lib/i18n/use-dashboard-labels";
import { evidenceFilename, isImageEvidence } from "./helpers";
import "./booking-detail.css";

/** An uploaded file with its short-lived link (missing when signing failed). */
export interface EvidenceFile {
  key: string;
  id?: string;
  signedUrl?: string | null;
}

/**
 * Attached files: images open in a new tab from a thumbnail grid; other files
 * are download rows. A file whose signed URL is missing stays listed but
 * disabled, with a tooltip. Used by the service receipt and by problem reports.
 */
export function EvidenceFiles({
  files,
  title,
  nameOf,
}: {
  files: EvidenceFile[];
  title?: string;
  /** Display name; defaults to the file name in the storage key. */
  nameOf?: (file: EvidenceFile, index: number) => string;
}) {
  const t = useTranslations("next.bookingDetail");
  const welperDetail = useWelperBookingDetailLabels();
  const named = files.map((file, index) => ({
    file,
    filename: nameOf ? nameOf(file, index) : evidenceFilename(file, welperDetail.attachmentFallback),
    key: file.id ?? `${file.key}-${index}`,
  }));
  const images = named.filter((entry) => isImageEvidence(entry.file));
  const others = named.filter((entry) => !isImageEvidence(entry.file));

  return (
    <div className="nx-col nx-gap-3">
      {title ? <h3 className="nx-h3">{title}</h3> : null}
      {images.length > 0 ? (
        <div className="nx-booking-detail-evidence-grid">
          {images.map(({ file, filename, key }) =>
            file.signedUrl ? (
              <a
                key={key}
                href={file.signedUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("evidenceViewAria", { name: filename })}
                className="nx-booking-detail-thumb"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                <img src={file.signedUrl} alt="" loading="lazy" />
              </a>
            ) : (
              <span
                key={key}
                role="img"
                tabIndex={0}
                title={welperDetail.previewUnavailable}
                className="nx-booking-detail-thumb nx-booking-detail-disabled"
                aria-label={t("evidenceUnavailableAria", { name: filename })}
              />
            ),
          )}
        </div>
      ) : null}
      {others.length > 0 ? (
        <div className="nx-col nx-gap-2">
          {others.map(({ file, filename, key }) =>
            file.signedUrl ? (
              <a
                key={key}
                href={file.signedUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("evidenceDownloadAria", { name: filename })}
                className="nx-booking-detail-file"
              >
                <Download size={16} aria-hidden />
                {filename}
              </a>
            ) : (
              <span
                key={key}
                tabIndex={0}
                title={welperDetail.previewUnavailable}
                className="nx-booking-detail-file nx-booking-detail-disabled"
                aria-label={t("evidenceUnavailableAria", { name: filename })}
              >
                <Paperclip size={16} aria-hidden />
                {filename}
              </span>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}

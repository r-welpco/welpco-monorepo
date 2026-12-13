import type { DisputeItem } from "@welpco/api-client/services/dispute-service";

const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "heic"]);

export interface EvidenceView {
  /** Links of the photos that can be shown, in upload order. */
  photos: string[];
  /** Other files (PDFs) that can be opened; `index` is the 1-based position among all files. */
  files: Array<{ index: number; url: string }>;
  /** Uploaded files whose link is missing right now. */
  unavailable: number;
}

/** Sorts a report's (or an answer's) evidence into what the screen can show. */
export function evidenceView(evidence: DisputeItem["evidence"]): EvidenceView {
  const view: EvidenceView = { photos: [], files: [], unavailable: 0 };
  let position = 0;
  for (const item of evidence ?? []) {
    if (item.type !== "file" || !item.key) continue;
    position += 1;
    if (!item.signedUrl) {
      view.unavailable += 1;
      continue;
    }
    const extension = item.key.slice(item.key.lastIndexOf(".") + 1).toLowerCase();
    if (IMAGE_EXTENSIONS.has(extension)) view.photos.push(item.signedUrl);
    else view.files.push({ index: position, url: item.signedUrl });
  }
  return view;
}

export function hasEvidenceFiles(evidence: DisputeItem["evidence"]): boolean {
  return (evidence ?? []).some((item) => item.type === "file" && !!item.key);
}

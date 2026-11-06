import { apiClient } from "../client";

/**
 * SHARE-001: welper work-portfolio CRUD + the upload pipeline.
 *
 * Upload contract (mirrors the dispute-evidence two-step pattern):
 *   1. Re-encode the picked image to JPEG, stripping ALL metadata including
 *      GPS (the BFF documents this as a client responsibility). Platform-
 *      specific: web does it in `apps/web/lib/media/reencode-image.ts`.
 *   2. `POST /api/profiles/me/portfolio/presign` with the re-encoded blob's
 *      type/size → short-lived S3 PUT URL.
 *   3. PUT the bytes directly to S3.
 *   4. `POST /api/profiles/me/portfolio` with the returned key → pending row.
 *
 * Once re-encoded we only ever presign `image/jpeg`.
 */

export type PortfolioPhotoStatus = "pending" | "approved" | "rejected";

export interface PortfolioPhoto {
  id: string;
  welperId: string;
  offeringId: string | null;
  s3Key: string;
  /** Resolved display URL; null when storage is unconfigured. */
  url: string | null;
  caption: string | null;
  sortOrder: number;
  status: PortfolioPhotoStatus;
  /** Set when status === "rejected". Surfaced honestly to the owner. */
  rejectionReason: string | null;
  createdAt: string;
}

interface PortfolioPresignResponse {
  uploadUrl: string;
  key: string;
  contentType: string;
  ttlSeconds: number;
}

/** Mirrors `PORTFOLIO_MAX_PHOTOS` on the BFF (24-photo cap → 409). */
export const PORTFOLIO_MAX_PHOTOS = 24;
/** Mirrors `PORTFOLIO_MAX_SIZE_BYTES` on the BFF (10 MB presign cap). */
export const PORTFOLIO_MAX_SIZE_BYTES = 10 * 1024 * 1024;
/** Caption cap — mirrors `UpdatePortfolioPhotoDto` / `CreatePortfolioPhotoDto`. */
export const PORTFOLIO_CAPTION_MAX_LENGTH = 200;

const PORTFOLIO_BASE = "/api/profiles/me/portfolio";

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

export async function listMyPortfolio(): Promise<PortfolioPhoto[]> {
  return apiClient.get<PortfolioPhoto[]>(PORTFOLIO_BASE);
}

export async function createPortfolioPhoto(input: {
  s3Key: string;
  caption?: string;
  offeringId?: string;
}): Promise<PortfolioPhoto> {
  return apiClient.post<PortfolioPhoto>(PORTFOLIO_BASE, input);
}

export async function updatePortfolioPhoto(
  photoId: string,
  input: { caption?: string; sortOrder?: number },
): Promise<PortfolioPhoto> {
  return apiClient.patch<PortfolioPhoto>(
    `${PORTFOLIO_BASE}/${encodeURIComponent(photoId)}`,
    input,
  );
}

export async function deletePortfolioPhoto(
  photoId: string,
): Promise<{ deleted: true }> {
  return apiClient.delete<{ deleted: true }>(
    `${PORTFOLIO_BASE}/${encodeURIComponent(photoId)}`,
  );
}

export async function reorderPortfolio(
  photoIds: string[],
): Promise<PortfolioPhoto[]> {
  return apiClient.patch<PortfolioPhoto[]>(`${PORTFOLIO_BASE}/reorder`, {
    photoIds,
  });
}

// ---------------------------------------------------------------------------
// Image errors (raised by platform re-encoders and the upload pipeline)
// ---------------------------------------------------------------------------

/** Thrown when the picked file cannot be decoded as an image. */
export class ImageDecodeError extends Error {
  constructor() {
    super("IMAGE_DECODE_FAILED");
    this.name = "ImageDecodeError";
  }
}

/** Thrown when the re-encoded JPEG still exceeds the 10 MB presign cap. */
export class ImageTooLargeError extends Error {
  constructor() {
    super("IMAGE_TOO_LARGE");
    this.name = "ImageTooLargeError";
  }
}

// ---------------------------------------------------------------------------
// Upload orchestration
// ---------------------------------------------------------------------------

export type PortfolioUploadStage = "processing" | "uploading" | "saving";

/**
 * Upload an already-prepared (metadata-stripped JPEG) image: presign → S3 PUT
 * → register. Resolves with the created (pending-moderation) photo row.
 *
 * Preparing the image is platform-specific (web: canvas re-encode; mobile:
 * native image manipulator), so callers do that first and emit "processing".
 */
export async function uploadPreparedPortfolioPhoto(input: {
  blob: Blob;
  caption?: string;
  offeringId?: string;
  onStage?: (stage: PortfolioUploadStage) => void;
}): Promise<PortfolioPhoto> {
  const { blob, caption, offeringId, onStage } = input;

  if (blob.size > PORTFOLIO_MAX_SIZE_BYTES) {
    throw new ImageTooLargeError();
  }

  onStage?.("uploading");
  const presign = await apiClient.post<PortfolioPresignResponse>(
    `${PORTFOLIO_BASE}/presign`,
    { contentType: "image/jpeg", fileSize: blob.size },
  );

  const putRes = await fetch(presign.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": presign.contentType },
    body: blob,
  });
  if (!putRes.ok) {
    throw new Error(`UPLOAD_PUT_FAILED_${putRes.status}`);
  }

  onStage?.("saving");
  return createPortfolioPhoto({
    s3Key: presign.key,
    caption: caption?.trim() ? caption.trim() : undefined,
    offeringId: offeringId || undefined,
  });
}

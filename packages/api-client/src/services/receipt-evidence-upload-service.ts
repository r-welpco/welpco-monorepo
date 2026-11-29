import { apiClient } from "../client";
import { isNativeUpload, readNativeUpload, type UploadInput } from "./upload-service";

/**
 * Photo for a service receipt: presign (welper, booking in progress), then PUT
 * the bytes straight to storage. Submit the returned keys as
 * `evidenceKeys` with `submitServiceReceipt`.
 */
interface PresignResponse {
  uploadUrl: string;
  key: string;
  contentType: string;
  ttlSeconds: number;
}

/** Mirrors `RECEIPT_EVIDENCE_CONTENT_TYPES` on the BFF: photos only. */
const ALLOWED_CONTENT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic"] as const;
type AllowedContentType = (typeof ALLOWED_CONTENT_TYPES)[number];

function contentTypeOf(file: { type: string }): AllowedContentType {
  const t = file.type === "image/jpg" ? "image/jpeg" : file.type;
  if (!ALLOWED_CONTENT_TYPES.includes(t as AllowedContentType)) {
    throw new Error(`Unsupported file type "${file.type || "unknown"}". We accept JPG, PNG, WEBP or HEIC photos.`);
  }
  return t as AllowedContentType;
}

export async function uploadReceiptEvidence(bookingId: string, file: UploadInput): Promise<{ key: string }> {
  const contentType = contentTypeOf(file);
  const body = isNativeUpload(file) ? await readNativeUpload(file) : file;
  const sizeBytes = body.size || (isNativeUpload(file) ? (file.size ?? 0) : 0);

  const presign = await apiClient.post<PresignResponse>(
    `/api/bookings/${bookingId}/service-receipt/evidence/presign`,
    { contentType, ...(sizeBytes > 0 ? { sizeBytes } : {}) },
  );

  const putRes = await fetch(presign.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body,
  });
  if (!putRes.ok) {
    throw new Error(`Upload failed (${putRes.status}). Please try again.`);
  }
  return { key: presign.key };
}

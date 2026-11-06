// Re-export of the shared service; importing the web client wires auth first.
import "@/lib/api/client";

import {
  uploadPreparedPortfolioPhoto,
  type PortfolioPhoto,
  type PortfolioUploadStage,
} from "@welpco/api-client/services/portfolio-service";
import { reencodeImageForUpload } from "@/lib/media/reencode-image";

export * from "@welpco/api-client/services/portfolio-service";
export {
  PORTFOLIO_ACCEPTED_INPUT_TYPES,
  PORTFOLIO_FILE_INPUT_ACCEPT,
  reencodeImageForUpload,
} from "@/lib/media/reencode-image";

/**
 * Full web pipeline: canvas re-encode (EXIF/GPS strip) → presign → S3 PUT →
 * register. Resolves with the created (pending-moderation) photo row.
 */
export async function uploadPortfolioPhoto(input: {
  file: File;
  caption?: string;
  offeringId?: string;
  onStage?: (stage: PortfolioUploadStage) => void;
}): Promise<PortfolioPhoto> {
  const { file, onStage, ...rest } = input;
  onStage?.("processing");
  const blob = await reencodeImageForUpload(file);
  return uploadPreparedPortfolioPhoto({ blob, onStage, ...rest });
}

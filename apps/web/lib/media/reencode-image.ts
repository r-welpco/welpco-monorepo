import {
  ImageDecodeError,
  ImageTooLargeError,
  PORTFOLIO_MAX_SIZE_BYTES,
} from "@welpco/api-client/services/portfolio-service";

/**
 * Browser half of the portfolio upload pipeline: re-encode the picked image
 * through a canvas so EXIF/GPS metadata never leaves the device.
 *
 * HEIC caveat: the BFF whitelist allows `image/heic`, but canvas decoding of
 * HEIC fails in most browsers, so the client accept-list intentionally
 * excludes it — users convert to JPG first.
 */

/**
 * Decodable-by-canvas formats only. HEIC is deliberately absent (see module
 * docblock) even though the BFF presign whitelist allows it.
 */
export const PORTFOLIO_ACCEPTED_INPUT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

/** `accept` attribute value for the file input. */
export const PORTFOLIO_FILE_INPUT_ACCEPT =
  PORTFOLIO_ACCEPTED_INPUT_TYPES.join(",");

const MAX_LONG_EDGE_PX = 2048;
const JPEG_QUALITY = 0.85;

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

async function decodeViaImageElement(file: File): Promise<DecodedImage> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new ImageDecodeError());
      el.src = objectUrl;
    });
    // Browsers apply EXIF orientation to <img> by default (CSS
    // `image-orientation: from-image`), and drawImage uses the oriented
    // dimensions — so naturalWidth/Height are already display-correct.
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      // `imageOrientation: "from-image"` bakes the EXIF rotation into the
      // pixels so the flag can be safely discarded with the rest of the
      // metadata on re-encode.
      const bitmap = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall through to the <img> path (older engines reject the options
      // bag or the format).
    }
  }
  return decodeViaImageElement(file);
}

/**
 * Re-encodes an image through a canvas: downscales to a 2048 px long edge and
 * exports as JPEG (quality 0.85). Canvas export writes pixels only — every
 * byte of container metadata (EXIF, GPS, IPTC, XMP) is dropped.
 */
export async function reencodeImageForUpload(file: File): Promise<Blob> {
  const decoded = await decodeImage(file);
  try {
    if (!decoded.width || !decoded.height) {
      throw new ImageDecodeError();
    }
    const scale = Math.min(
      1,
      MAX_LONG_EDGE_PX / Math.max(decoded.width, decoded.height),
    );
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new ImageDecodeError();
    }
    // Fill white first: JPEG has no alpha, and transparent PNG regions would
    // otherwise export as black.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(decoded.source, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY);
    });
    if (!blob || blob.size === 0) {
      throw new ImageDecodeError();
    }
    if (blob.size > PORTFOLIO_MAX_SIZE_BYTES) {
      // Practically unreachable at 2048 px / q0.85, but the BFF cap is 10 MB
      // and we must fail honestly rather than let the presign 400.
      throw new ImageTooLargeError();
    }
    return blob;
  } finally {
    decoded.cleanup();
  }
}

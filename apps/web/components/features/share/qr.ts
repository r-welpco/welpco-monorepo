import QRCode from "qrcode";

/**
 * QR code with the Welpco logomark in the centre. Modules are near-black on
 * solid white and the error correction is level H, so the centre chip (about
 * a fifth of the code) stays well inside what a scanner can recover.
 */
const QR_DARK = "#14231A";
const QR_LIGHT = "#FFFFFF";
const LOGO_SRC = "/logos/Welpco_Isotype_Primary_Reg_128x128.svg";
const LOGO_RATIO = 0.2;
const CHIP_RATIO = 0.28;

let logoImagePromise: Promise<HTMLImageElement> | null = null;

/** The public logomark as a drawable image (width and height added when the SVG has none). */
function loadLogoImage(): Promise<HTMLImageElement> {
  if (!logoImagePromise) {
    logoImagePromise = (async () => {
      const res = await fetch(LOGO_SRC);
      if (!res.ok) throw new Error("logo fetch failed");
      let svgText = await res.text();
      if (!/<svg[^>]*\swidth=/.test(svgText)) {
        svgText = svgText.replace(/<svg/, '<svg width="512" height="512"');
      }
      const url = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml" }));
      try {
        return await new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error("logo decode failed"));
          img.src = url;
        });
      } finally {
        // The image keeps its decoded bitmap; the URL can go.
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }
    })();
    logoImagePromise.catch(() => {
      logoImagePromise = null;
    });
  }
  return logoImagePromise;
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draw the code for `target` onto `canvas` at `size` pixels. */
export async function composeQr(canvas: HTMLCanvasElement, target: string, size: number): Promise<void> {
  await QRCode.toCanvas(canvas, target, {
    errorCorrectionLevel: "H",
    width: size,
    margin: 2,
    color: { dark: QR_DARK, light: QR_LIGHT },
  });
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  try {
    const logo = await loadLogoImage();
    const chip = Math.round(size * CHIP_RATIO);
    const mark = Math.round(size * LOGO_RATIO);
    const chipAt = Math.round((size - chip) / 2);
    const markAt = Math.round((size - mark) / 2);
    ctx.fillStyle = QR_LIGHT;
    roundedRect(ctx, chipAt, chipAt, chip, chip, Math.round(chip * 0.22));
    ctx.fill();
    ctx.drawImage(logo, markAt, markAt, mark, mark);
  } catch {
    // Without the logomark the plain code still scans.
  }
}

/** A 1024px PNG of the code, saved as `filename`. */
export async function downloadQr(target: string, filename: string): Promise<void> {
  const canvas = document.createElement("canvas");
  await composeQr(canvas, target, 1024);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("QR export failed");
  downloadPng(blob, filename);
}

export function downloadPng(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

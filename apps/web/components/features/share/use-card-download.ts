import { useState } from "react";
import { downloadPng } from "./qr";

// A visibility change or failed render must never save an error page as a PNG.
export function useCardDownload() {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function download(url: string, filename: string) {
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch(url);
      if (!response.ok || !response.headers.get("content-type")?.startsWith("image/png")) {
        throw new Error("Card unavailable");
      }
      downloadPng(await response.blob(), filename);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  return { pending, failed, download };
}

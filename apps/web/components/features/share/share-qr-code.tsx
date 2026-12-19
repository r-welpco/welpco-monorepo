"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { composeQr, downloadQr } from "./qr";
import { Box } from "@welpco/ui/box";
import { Button } from "@welpco/ui/button";
import { Flex } from "@welpco/ui/flex";
import { Text } from "@welpco/ui/text";
import { SEMANTIC_COLOR } from "@welpco/ui/tokens";
import { Download } from "lucide-react";

interface ShareQrCodeProps {
  /** Absolute QR target, already carrying `?src=qr`. */
  target: string;
  /** Filename slug: handle when claimed, welper id otherwise. */
  slug: string;
  downloadLabel: string;
  downloadingLabel: string;
  qrAriaLabel: string;
}

export function ShareQrCode({
  target,
  slug,
  downloadLabel,
  downloadingLabel,
  qrAriaLabel,
}: ShareQrCodeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [downloading, setDownloading] = useState(false);

  const [failed, setFailed] = useState(false);
  const t = useTranslations("dashboard.share");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) void composeQr(canvas, target, 512).catch(() => setFailed(true));
  }, [target]);

  const handleDownload = useCallback(async () => {
    setDownloading(true);
    setFailed(false);
    try {
      await downloadQr(target, `welpco-${slug}-qr.png`);
    } catch {
      setFailed(true);
    } finally {
      setDownloading(false);
    }
  }, [target, slug]);

  return (
    <Flex direction="column" align="start" gap="3">
      <Box
        style={{
          // White surround in both themes — the quiet zone is part of the code.
          backgroundColor: "#FFFFFF",
          borderRadius: "var(--radius-3)",
          border: "1px solid var(--gray-6)",
          padding: "8px",
          lineHeight: 0,
        }}
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={qrAriaLabel}
          style={{ width: "180px", height: "180px", display: "block" }}
        />
      </Box>
      {failed && <span role="alert">{t("qrError")}</span>}
      <Button
        size="2"
        variant="soft"
        color={SEMANTIC_COLOR.primary}
        onClick={() => void handleDownload()}
        disabled={downloading}
      >
        <Download size={16} aria-hidden="true" />
        <Text as="span" size="2">
          {downloading ? downloadingLabel : downloadLabel}
        </Text>
      </Button>
    </Flex>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, Download } from "lucide-react";

import { ClaimHandleForm } from "@/components/features/share/claim-handle-form";
import { ShareQrCode } from "@/components/features/share/share-qr-code";
import {
  Badge,
  Btn,
  Callout,
  ErrorState,
  Input,
  Page,
  PageHeader,
  Section,
  Skeleton,
} from "@/components/next/ui";
import { useAppOrigin } from "@/lib/hooks/use-app-origin";
import type { DashboardServerUser } from "@/lib/hooks/use-dashboard-user";
import { useProfileViewStats, useShareProfileInfo } from "@/lib/hooks/use-share-hub";

import "./share.css";

/**
 * Share hub: profile link (plus the set-once handle claim), QR code, share
 * cards in three formats and both languages, and profile-view totals. Every
 * link and asset carries its `src` code (`link`, `qr`, `story`, `square`, `og`).
 */

const CARD_FORMATS = [
  { format: "story", width: 1080, height: 1920 },
  { format: "square", width: 1080, height: 1080 },
  { format: "landscape", width: 1200, height: 630 },
] as const;

/** Cards are offered in both languages: they travel, the dashboard locale does not. */
const CARD_LANGS = ["en", "fr"] as const;

/** `src` codes the BFF whitelists; anything else is shown as received. */
const KNOWN_SRC = [
  "link",
  "qr",
  "story",
  "square",
  "og",
  "qr-story",
  "qr-square",
  "qr-landscape",
  "direct",
  "unknown",
] as const;
type KnownSrc = (typeof KNOWN_SRC)[number];

function isKnownSrc(src: string): src is KnownSrc {
  return (KNOWN_SRC as readonly string[]).includes(src);
}

const LINK_INPUT_ID = "nx-share-link";
const FRAME_HEIGHT = 96;

export function ShareScreen({ user }: { user: DashboardServerUser }) {
  const t = useTranslations("dashboard.share");
  const tn = useTranslations("next.share");
  const tc = useTranslations("next.shell.common");
  const shareInfo = useShareProfileInfo();
  const viewStats = useProfileViewStats();

  // For welpers the session user id is the public welper id; the query only
  // adds the handle. Falling back keeps the hub usable while /me is slow.
  const welperId = shareInfo.data?.welperId ?? user.id;
  const handle = shareInfo.data?.handle ?? null;

  const { origin, host } = useAppOrigin();
  const profilePath = handle ? `/w/${handle}` : `/welper/${welperId}`;
  const displayUrl = `${host}${profilePath}`;
  const copyUrl = `${origin}${profilePath}?src=link`;
  const qrTarget = `${origin}${profilePath}?src=qr`;
  const slug = handle ?? welperId;

  const [copied, setCopied] = useState(false);
  const copyResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(copyUrl);
      setCopied(true);
      if (copyResetRef.current) clearTimeout(copyResetRef.current);
      copyResetRef.current = setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard unavailable (permissions, insecure context): the URL stays
      // visible in the field for manual selection.
    }
  }, [copyUrl]);
  useEffect(
    () => () => {
      if (copyResetRef.current) clearTimeout(copyResetRef.current);
    },
    [],
  );

  const stats = viewStats.data;
  const visibleSrcTotals = (stats?.totalsBySrc ?? []).filter((row) => row.count > 0);

  return (
    <Page maxWidth={860}>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      {/* 1. Link and handle */}
      <Section title={t("link.title")}>
        <p className="nx-muted" style={{ margin: 0 }}>
          {t("link.subtitle")}
        </p>

        {shareInfo.isError ? (
          <ErrorState
            message={t("link.loadError")}
            retryLabel={tc("retry")}
            onRetry={() => void shareInfo.refetch()}
          />
        ) : shareInfo.isPending ? (
          <div role="status" aria-label={tc("loading")}>
            <Skeleton height={44} style={{ maxWidth: 520 }} />
          </div>
        ) : (
          <>
            <div className="nx-share-link-row">
              <label htmlFor={LINK_INPUT_ID} className="nx-share-sr">
                {tn("linkFieldLabel")}
              </label>
              <Input
                id={LINK_INPUT_ID}
                type="text"
                readOnly
                value={displayUrl}
                onFocus={(event) => event.currentTarget.select()}
              />
              <Btn variant={copied ? "tint" : "primary"} onClick={() => void handleCopy()}>
                {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
                {copied ? t("link.copied") : t("link.copy")}
              </Btn>
              <span className="nx-share-sr" role="status">
                {copied ? tn("copiedStatus") : ""}
              </span>
            </div>
            <p className="nx-small" style={{ margin: 0 }}>
              {t("link.srcNote")}
            </p>

            {handle ? (
              <Callout tone="green" title={tn("handleClaimed", { url: `${host}/w/${handle}` })}>
                {t("handle.claimedNote")}
              </Callout>
            ) : (
              <div className="nx-share-divider">
                <h3 className="nx-h3">{tn("handleTitle")}</h3>
                <p className="nx-muted" style={{ margin: 0 }}>
                  {t("handle.intro")}
                </p>
                <ClaimHandleForm />
              </div>
            )}
          </>
        )}
      </Section>

      {/* 2. QR code */}
      <Section title={t("qr.title")}>
        <p className="nx-muted" style={{ margin: 0 }}>
          {t("qr.subtitle")}
        </p>
        {shareInfo.isPending ? (
          <div role="status" aria-label={tc("loading")}>
            <Skeleton width={196} height={196} />
          </div>
        ) : (
          <div className="nx-share-qr">
            <ShareQrCode
              target={qrTarget}
              slug={slug}
              downloadLabel={t("qr.download")}
              downloadingLabel={t("qr.downloading")}
              qrAriaLabel={t("qr.aria")}
            />
          </div>
        )}
      </Section>

      {/* 3. Share cards */}
      <Section title={t("cards.title")} gap={16}>
        <p className="nx-muted" style={{ margin: 0 }}>
          {t("cards.subtitle")}
        </p>
        <div className="nx-share-cards">
          {CARD_FORMATS.map(({ format, width, height }) => (
            <div key={format} className="nx-share-card">
              <div className="nx-share-frame" aria-hidden>
                <span style={{ width: Math.round((FRAME_HEIGHT * width) / height) }} />
              </div>
              <div className="nx-col">
                <h3 className="nx-h3">{t(`cards.formats.${format}`)}</h3>
                <span className="nx-small">
                  {width} × {height}
                </span>
              </div>
              <div className="nx-share-card-actions">
                {CARD_LANGS.map((lang) => (
                  <a
                    key={lang}
                    className="nx-btn nx-btn-secondary"
                    href={`/api/share-card/${welperId}?format=${format}&lang=${lang}`}
                    download={`welpco-${slug}-${format}-${lang}.png`}
                    aria-label={t(`cards.downloadLang.${lang}Aria`, {
                      format: t(`cards.formats.${format}`),
                    })}
                  >
                    <Download size={16} aria-hidden />
                    {t(`cards.downloadLang.${lang}`)}
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Section>

      {/* 4. Profile views */}
      <Section title={t("views.title")}>
        {viewStats.isError ? (
          <ErrorState
            message={tc("loadError")}
            retryLabel={tc("retry")}
            onRetry={() => void viewStats.refetch()}
          />
        ) : viewStats.isPending ? (
          <div role="status" aria-label={tc("loading")}>
            <Skeleton height={56} style={{ maxWidth: 320 }} />
          </div>
        ) : !stats || stats.total === 0 ? (
          <p className="nx-muted" style={{ margin: 0 }}>
            {t("views.empty")}
          </p>
        ) : (
          <>
            <dl className="nx-share-stats">
              <div>
                <dt>{tn("viewsLast30")}</dt>
                <dd>{stats.last30DaysTotal}</dd>
              </div>
              <div>
                <dt>{tn("viewsAllTime")}</dt>
                <dd>{stats.total}</dd>
              </div>
            </dl>
            {visibleSrcTotals.length > 0 ? (
              <ul className="nx-share-src" aria-label={tn("viewsBySource")}>
                {visibleSrcTotals.map((row) => (
                  <li key={row.src}>
                    <Badge tone="gray">
                      {isKnownSrc(row.src) ? t(`views.src.${row.src}`) : row.src}: {row.count}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </Section>
    </Page>
  );
}

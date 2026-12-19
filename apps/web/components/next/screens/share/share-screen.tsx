"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BarChart3, Check, Copy, Download, Images, Link2, QrCode, Share2 } from "lucide-react";

import { Btn, LinkBtn, Callout, ErrorState, Input, Page, PageHeader, Skeleton } from "@/components/next/ui";
import { Panel } from "@/components/next/ui/panel";
import { useAppOrigin } from "@/lib/hooks/use-app-origin";
import type { DashboardServerUser } from "@/lib/hooks/use-dashboard-user";
import { useProfileViewStats, useShareAccess } from "@/lib/hooks/use-share-hub";
import { HandleClaim } from "./handle-claim";
import { composeQr, downloadQr } from "@/components/features/share/qr";
import { useCardDownload } from "@/components/features/share/use-card-download";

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

/** The code on a white tile (the quiet zone is part of the code), with its download. */
function QrBlock({ target, slug }: { target: string; slug: string }) {
  const t = useTranslations("dashboard.share");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) void composeQr(canvas, target, 512).catch(() => setFailed(true));
  }, [target]);

  async function download() {
    setDownloading(true);
    setFailed(false);
    try {
      await downloadQr(target, `welpco-${slug}-qr.png`);
    } catch {
      setFailed(true);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="nx-share-qr">
      <span className="nx-share-qr-tile">
        <canvas ref={canvasRef} role="img" aria-label={t("qr.aria")} />
      </span>
      <Btn variant="tint" loading={downloading} onClick={() => void download()}>
        {downloading ? null : <Download size={16} aria-hidden />}
        {downloading ? t("qr.downloading") : t("qr.download")}
      </Btn>
      {failed && <span role="alert">{t("qrError")}</span>}
    </div>
  );
}

/** A share card as it will look; an outline of its shape if the image can't load. */
function CardPreview({ src, alt, ratio }: { src: string; alt: string; ratio: number }) {
  const [failed, setFailed] = useState(false);
  const t = useTranslations("dashboard.share");
  return (
    <div className="nx-share-frame">
      {failed ? (
        <span className="nx-small" role="status">{t("cardError")}</span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- generated on demand by /api/share-card
        <img src={src} alt={alt} loading="lazy" style={{ aspectRatio: ratio }} onError={() => setFailed(true)} />
      )}
    </div>
  );
}

export function ShareScreen({ user }: { user: DashboardServerUser }) {
  const t = useTranslations("dashboard.share");
  const tn = useTranslations("next.share");
  const tc = useTranslations("next.shell.common");
  const locale = useLocale();
  const previewLang = locale === "fr" ? "fr" : "en";
  const shareInfo = useShareAccess(user.id);
  const cards = useCardDownload();
  const viewStats = useProfileViewStats();

  const welperId = user.id;
  const handle = shareInfo.data?.handle ?? null;
  const { origin, host } = useAppOrigin();

  const profilePath = handle ? `/w/${handle}` : `/welper/${welperId}`;
  const displayUrl = `${host}${profilePath}`;
  const copyUrl = `${origin}${profilePath}?src=link`;
  const qrTarget = `${origin}${profilePath}?src=qr`;
  const slug = handle ?? welperId;

  const [failure, setFailure] = useState<"copyError" | "shareError" | null>(null);
  const [copied, setCopied] = useState(false);
  const copyResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleCopy = useCallback(async () => {
    setFailure(null);
    try {
      await navigator.clipboard.writeText(copyUrl);
      setCopied(true);
      if (copyResetRef.current) clearTimeout(copyResetRef.current);
      copyResetRef.current = setTimeout(() => setCopied(false), 2500);
    } catch {
      setFailure("copyError");
    }
  }, [copyUrl]);
  useEffect(
    () => () => {
      if (copyResetRef.current) clearTimeout(copyResetRef.current);
    },
    [],
  );

  // The phone's own share sheet, where the browser has one.
  const [canShare, setCanShare] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setCanShare(typeof navigator.share === "function"));
    return () => cancelAnimationFrame(frame);
  }, []);
  const handleShare = useCallback(async () => {
    setFailure(null);
    try {
      await navigator.share({ title: t("title"), url: copyUrl });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setFailure("shareError");
    }
  }, [copyUrl, t]);

  const stats = viewStats.data;
  const srcTotals = (stats?.totalsBySrc ?? []).filter((row) => row.count > 0).sort((a, b) => b.count - a.count);
  const srcMax = srcTotals.reduce((max, row) => Math.max(max, row.count), 0);

  const blocked = shareInfo.data?.blockedReason;
  if (shareInfo.isError || shareInfo.isPending || shareInfo.isFetching || blocked) {
    return (
      <Page>
        <PageHeader title={t("title")} />
        {shareInfo.isFetching || shareInfo.isPending ? (
          <div role="status" aria-label={tc("loading")}><Skeleton height={96} /></div>
        ) : shareInfo.isError || !blocked ? (
          <ErrorState message={t("link.loadError")} retryLabel={tc("retry")} onRetry={() => void shareInfo.refetch()} />
        ) : (
          <Callout role="status" action={<LinkBtn href="/dashboard/profile">{t("review")}</LinkBtn>}>
            {t(blocked)}
          </Callout>
        )}
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <Panel Icon={Link2} title={t("link.title")} lead={t("link.subtitle")} status={{ tone: "green", label: t("live") }}>
        <div className="nx-share-link-row">
          <label htmlFor={LINK_INPUT_ID} className="nx-sr">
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
          {canShare ? (
            <Btn variant="secondary" onClick={() => void handleShare()}>
              <Share2 size={16} aria-hidden />
              {tn("share")}
            </Btn>
          ) : null}
          <span className="nx-sr" role="status">
            {copied ? tn("copiedStatus") : ""}
          </span>
        </div>
        {failure && <span className="nx-error" role="alert">{t(failure)}</span>}
        <p className="nx-small" style={{ margin: 0 }}>
          {t("link.srcNote")}
        </p>

        {handle ? (
          <Callout tone="green" title={tn("handleClaimed", { url: `${host}/w/${handle}` })}>
            {t("handle.claimedNote")}
          </Callout>
        ) : (
          <div className="nx-share-divider">
            <div className="nx-col" style={{ gap: 4 }}>
              <h4 className="nx-panel-sub">{tn("handleTitle")}</h4>
              <p className="nx-muted" style={{ margin: 0 }}>
                {t("handle.intro")}
              </p>
            </div>
            <HandleClaim />
          </div>
        )}
      </Panel>

      {/* 2. QR code */}
      <Panel Icon={QrCode} title={t("qr.title")} lead={t("qr.subtitle")}>
        <QrBlock target={qrTarget} slug={slug} />
      </Panel>

      {/* 3. Share cards */}
      <Panel Icon={Images} title={t("cards.title")} lead={t("cards.subtitle")}>
        {cards.failed && <span role="alert" className="nx-error">{t("cardError")}</span>}
        <div className="nx-share-cards">
          {CARD_FORMATS.map(({ format, width, height }) => {
            const formatName = t(`cards.formats.${format}`);
            return (
              <div key={format} className="nx-share-card">
                <CardPreview
                  src={`/api/share-card/${welperId}?format=${format}&lang=${previewLang}`}
                  alt={tn("cardPreviewAlt", { format: formatName })}
                  ratio={width / height}
                />
                <div className="nx-col" style={{ gap: 2 }}>
                  <span className="nx-strong">{formatName}</span>
                  <span className="nx-small">
                    {width} × {height}
                  </span>
                </div>
                <div className="nx-share-card-actions">
                  {CARD_LANGS.map((lang) => (
                    <button
                      type="button"
                      disabled={cards.pending}
                      key={lang}
                      className="nx-btn nx-btn-secondary nx-btn-sm"
                      onClick={() => void cards.download(
                        `/api/share-card/${welperId}?format=${format}&lang=${lang}`,
                        `welpco-${slug}-${format}-${lang}.png`,
                      )}
                      aria-label={t(`cards.downloadLang.${lang}Aria`, { format: formatName })}
                    >
                      <Download size={16} aria-hidden />
                      {t(`cards.downloadLang.${lang}`)}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Panel>

      {/* 4. Profile views */}
      <Panel Icon={BarChart3} title={t("views.title")}>
        {viewStats.isError ? (
          <ErrorState message={tc("loadError")} retryLabel={tc("retry")} onRetry={() => void viewStats.refetch()} />
        ) : viewStats.isPending ? (
          <div role="status" aria-label={tc("loading")}>
            <Skeleton height={72} style={{ maxWidth: 360, borderRadius: 14 }} />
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
            {srcTotals.length > 0 ? (
              <ul className="nx-share-src" aria-label={tn("viewsBySource")}>
                {srcTotals.map((row) => (
                  <li key={row.src}>
                    <span className="nx-share-src-name">
                      {isKnownSrc(row.src) ? t(`views.src.${row.src}`) : row.src}
                    </span>
                    <span className="nx-share-src-bar" aria-hidden>
                      <span style={{ width: `${Math.max(4, (row.count / srcMax) * 100)}%` }} />
                    </span>
                    <span className="nx-share-src-count">{row.count}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </Panel>
    </Page>
  );
}

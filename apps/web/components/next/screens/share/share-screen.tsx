"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BarChart3, Check, Copy, Download, Images, Link2, Maximize2, Share2 } from "lucide-react";

import { publicWelperDisplayName } from "@/lib/display-name";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import { Avatar, Btn, LinkBtn, Callout, ErrorState, Input, Page, PageHeader, Skeleton } from "@/components/next/ui";
import { Dialog } from "@/components/next/ui/dialog";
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

const LINK_INPUT_ID = "nx-share-link";

/** The code on a white tile (the quiet zone is part of the code), with its download. */
function QrBlock({ target, slug, name }: { target: string; slug: string; name: string }) {
  const t = useTranslations("dashboard.share");
  const [large, setLarge] = useState(false);
  const [qrImage, setQrImage] = useState<string>();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) void composeQr(canvas, target, 512)
      .then(() => setQrImage(canvas.toDataURL()))
      .catch(() => setFailed(true));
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
      <strong>{t("scan")}</strong>
      <button type="button" aria-label={t("showQr")} className="nx-share-qr-tile" disabled={!qrImage} onClick={() => setLarge(true)}>
        <canvas ref={canvasRef} role="img" aria-label={t("qr.aria")} />
        <Maximize2 size={18} aria-hidden />
      </button>
      <Dialog open={large} onOpenChange={setLarge} title={name} description={t("scan")}>
        {qrImage && (
          // eslint-disable-next-line @next/next/no-img-element -- local QR canvas
          <img className="nx-share-enlarged" src={qrImage} alt={t("qr.aria")} />
        )}
      </Dialog>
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
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const t = useTranslations("dashboard.share");
  return (
    <div className="nx-share-frame">
      {failed ? (
        <span className="nx-small" role="status">{t("cardError")}</span>
      ) : (
        <>
          <button type="button" onClick={() => setOpen(true)} aria-label={alt}>
            {/* eslint-disable-next-line @next/next/no-img-element -- generated on demand by /api/share-card */}
            <img src={src} alt="" loading="lazy" style={{ aspectRatio: ratio }} onError={() => setFailed(true)} />
            <Maximize2 size={18} aria-hidden />
          </button>
          <Dialog open={open} onOpenChange={setOpen} title={alt} size="lg">
            {/* eslint-disable-next-line @next/next/no-img-element -- generated share card */}
            <img className="nx-share-enlarged" src={src} alt={alt} onError={() => setFailed(true)} />
          </Dialog>
        </>
      )}
    </div>
  );
}

export function ShareScreen({ user }: { user: DashboardServerUser }) {
  const t = useTranslations("dashboard.share");
  const tn = useTranslations("next.share");
  const tc = useTranslations("next.shell.common");
  const locale = useLocale();
  const [previewLang, setPreviewLang] = useState(locale === "fr" ? "fr" : "en");
  const categoryName = useCategoryDisplayName();
  const shareInfo = useShareAccess(user.id);
  const cards = useCardDownload();
  const [showViews, setShowViews] = useState(false);

  const welperId = user.id;
  const handle = shareInfo.data?.handle ?? null;
  const { origin, host } = useAppOrigin();

  const profilePath = handle ? `/w/${handle}` : `/welper/${welperId}`;
  const displayUrl = `${host}${profilePath}`;
  const profile = shareInfo.data?.profile;
  const name = publicWelperDisplayName(profile);
  const service = profile?.serviceOfferings[0]?.categoryName;
  const intro = t("intro", { name });
  const copyUrl = `${origin}${profilePath}?src=link`;
  const qrTarget = `${origin}${profilePath}?src=qr`;
  const slug = handle ?? welperId;

  const [failure, setFailure] = useState<"copyError" | "shareError" | null>(null);
  const [copied, setCopied] = useState<"link" | "message" | null>(null);
  const copyResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleCopy = useCallback(async (kind: "link" | "message") => {
    setFailure(null);
    try {
      await navigator.clipboard.writeText(kind === "link" ? copyUrl : `${intro}\n${copyUrl}`);
      setCopied(kind);
      if (copyResetRef.current) clearTimeout(copyResetRef.current);
      copyResetRef.current = setTimeout(() => setCopied(null), 2500);
    } catch {
      setFailure("copyError");
    }
  }, [copyUrl, intro]);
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
      await navigator.share({ title: name, text: intro, url: copyUrl });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setFailure("shareError");
    }
  }, [copyUrl, name, intro]);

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
      <PageHeader title={t("title")} actions={
        <Btn variant="secondary" size="sm" onClick={() => setShowViews(true)}>
          <BarChart3 size={17} aria-hidden />{t("views.title")}
        </Btn>
      } />
      <Dialog open={showViews} onOpenChange={setShowViews} title={t("views.title")}>
        <ProfileViews />
      </Dialog>
      <Panel Icon={Link2} title={t("link.title")} status={{ tone: "green", label: t("live") }}
        aside={<QrBlock name={name} key={qrTarget} target={qrTarget} slug={slug} />}>
        <div className="nx-share-person">
          <Avatar name={name} src={profile?.profilePhotoUrl ?? null} size={52} />
          <div>
            <strong>{name}</strong>
            <div className="nx-small">{[service && categoryName(service), profile?.serviceAreaInfo?.city].filter(Boolean).join(" · ")}</div>
          </div>
          <LinkBtn variant="secondary" size="sm" href={profilePath}>{t("preview")}</LinkBtn>
        </div>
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
          <Btn variant={copied === "link" ? "tint" : "primary"} onClick={() => void handleCopy("link")}>
            {copied === "link" ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
            {copied === "link" ? t("link.copied") : t("link.copy")}
          </Btn>
          {canShare ? (
            <Btn variant="secondary" onClick={() => void handleShare()}>
              <Share2 size={16} aria-hidden />
              {tn("share")}
            </Btn>
          ) : null}
          <span className="nx-sr" role="status">
            {copied === "message" ? t("link.copied") : copied ? tn("copiedStatus") : ""}
          </span>
        </div>
        {failure && <span className="nx-error" role="alert">{t(failure)}</span>}
        <details className="nx-share-action">
          <summary>{t("message")}</summary>
          <p>{intro}</p>
          <Btn variant="tint" onClick={() => void handleCopy("message")}>
            <Copy size={16} aria-hidden />
            {copied === "message" ? t("link.copied") : t("copyMessage")}
          </Btn>
        </details>
        {handle ? (
          <span className="nx-small" role="status">{t("handle.ready")}</span>
        ) : (
          <details className="nx-share-action">
            <summary>{tn("handleTitle")}</summary>
            <div className="nx-share-divider"><HandleClaim name={name} service={service ? categoryName(service) : undefined} /></div>
          </details>
        )}
      </Panel>

      {/* 3. Share cards */}
      <Panel Icon={Images} title={t("cards.title")} lead={t("cardHint")}>
        <div className="nx-share-languages" role="group" aria-label={t("language")}>
          {CARD_LANGS.map((lang) => (
            <Btn key={lang} size="sm" variant={lang === previewLang ? "primary" : "secondary"}
              aria-pressed={lang === previewLang} onClick={() => setPreviewLang(lang)}>
              {t(`cards.downloadLang.${lang}`)}
            </Btn>
          ))}
        </div>
        {cards.failed && <span role="alert" className="nx-error">{t("cardError")}</span>}
        <div className="nx-share-cards">
          {CARD_FORMATS.map(({ format, width, height }) => {
            const formatName = t(`cards.formats.${format}`);
            return (
              <div key={format} className="nx-share-card">
                <CardPreview key={previewLang + slug}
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
                  <button
                    type="button"
                    disabled={cards.pending}
                    className="nx-btn nx-btn-secondary nx-btn-sm"
                    onClick={() => void cards.download(
                      `/api/share-card/${welperId}?format=${format}&lang=${previewLang}`,
                      `welpco-${slug}-${format}-${previewLang}.png`,
                    )}
                    aria-label={t(`cards.downloadLang.${previewLang}Aria`, { format: formatName })}
                  >
                    <Download size={16} aria-hidden />
                    {t("downloadCard")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </Panel>
    </Page>
  );
}

function ProfileViews() {
  const t = useTranslations("dashboard.share.views");
  const common = useTranslations("next.shell.common");
  const locale = useLocale();
  const [recent, setRecent] = useState(true);
  const { data, isPending, isError, refetch } = useProfileViewStats();
  if (isPending) return <div role="status" aria-label={common("loading")}><Skeleton height={96} /></div>;
  if (isError) return <ErrorState message={t("error")} retryLabel={common("retry")} onRetry={() => void refetch()} />;
  const rows = recent ? data.last30DaysBySrc : data.totalsBySrc;
  const total = recent ? data.last30DaysTotal : data.total;
  return (
    <div className="nx-col nx-gap-4">
      <div className="nx-share-stats">
        <button type="button" aria-pressed={recent} onClick={() => setRecent(true)}>
          {t("recent")}<strong>{data.last30DaysTotal.toLocaleString(locale)}</strong>
        </button>
        <button type="button" aria-pressed={!recent} onClick={() => setRecent(false)}>
          {t("lifetime")}<strong>{data.total.toLocaleString(locale)}</strong>
        </button>
      </div>
      <div aria-live="polite" className="nx-col nx-gap-3">
        {!total ? <span className="nx-muted">{t(data.total ? "quiet" : "empty")}</span> : rows && (
          <>
            <strong>{t("sources")}</strong>
            <ul className="nx-share-src">
              {rows.map(({ src, count }) => (
                <li key={src}>
                  <span>{t(`src.${src}`)}</span>
                  <span className="nx-share-src-bar" aria-hidden>
                    <span style={{ width: `${100 * count / total}%` }} />
                  </span>
                  <span className="nx-share-src-count">{count.toLocaleString(locale)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <span className="nx-small">{t("note")}</span>
    </div>
  );
}

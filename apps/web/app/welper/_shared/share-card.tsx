import { ImageResponse } from "next/og";
import QRCode from "qrcode";
import type { ReactElement } from "react";
import type { PublicWelperProfile } from "@/types";
import frMessages from "@/messages/fr.json";
import { publicWelperDisplayName } from "@/lib/display-name";
import { categoryChipNames } from "./profile-data";
import { displayHost } from "./app-origin";
import {
  BrandFrame,
  CHIP_BG,
  CHIP_BORDER,
  CHIP_TEXT,
  GRASS,
  INK,
  Isotype,
  MUTED,
  ShieldIcon,
  StarIcon,
  Wordmark,
  fetchPhotoDataUri,
  initialsFor,
} from "./profile-og";

// Keep source attribution inside the QR. Printed links are for people to type.
export const SHARE_CARD_FORMATS = ["story", "square", "landscape"] as const;
export type ShareCardFormat = (typeof SHARE_CARD_FORMATS)[number];

export const SHARE_CARD_LANGS = ["en", "fr"] as const;
export type ShareCardLang = (typeof SHARE_CARD_LANGS)[number];

export const SHARE_CARD_SIZES: Record<ShareCardFormat, { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
  landscape: { width: 1200, height: 630 },
};

/** src code carried by each format's embedded QR target (scans ≠ typed visits). */
export const SHARE_CARD_QR_SRC: Record<ShareCardFormat, string> = {
  story: "qr-story",
  square: "qr-square",
  landscape: "qr-landscape",
};

/* ------------------------------------------------------------------ */
/* Card copy — EN/FR inline dictionary (outside next-intl)             */
/* ------------------------------------------------------------------ */

interface CardText {
  reviewSingular: string;
  reviewPlural: string;
  backgroundChecked: string;
  scanToBook: string;
  tagline: string;
}

const CARD_TEXT: Record<ShareCardLang, CardText> = {
  en: {
    reviewSingular: "review",
    reviewPlural: "reviews",
    backgroundChecked: "Background-checked",
    scanToBook: "Scan to book",
    tagline: "See services and availability",
  },
  fr: {
    reviewSingular: "avis",
    reviewPlural: "avis",
    backgroundChecked: "Antécédents vérifiés",
    scanToBook: "Scannez pour réserver",
    tagline: "Services et disponibilités",
  },
};

export function isShareCardLang(value: string | null): value is ShareCardLang {
  return value !== null && (SHARE_CARD_LANGS as readonly string[]).includes(value);
}

/* ------------------------------------------------------------------ */
/* Category chips — taxonomy names arrive from the BFF in English      */
/* ------------------------------------------------------------------ */

/**
 * The taxonomy stores one English name per category, so a FR card would
 * otherwise print English chips under translated copy. This reuses the same
 * map the dashboard uses (`useCategoryDisplayName`) rather than keeping a
 * second list that could drift. English names are already display names.
 */
const CATEGORY_NAMES: Record<ShareCardLang, Record<string, string>> = {
  en: {},
  fr: frMessages.auth.register.categoryNames,
};

/** Localized chip label, falling back to the English name when unmapped. */
export function shareCardCategoryName(
  englishName: string,
  lang: ShareCardLang,
): string {
  return CATEGORY_NAMES[lang][englishName] ?? englishName;
}

/* ------------------------------------------------------------------ */
/* URL helpers                                                         */
/* ------------------------------------------------------------------ */

function profilePath(
  profile: Pick<PublicWelperProfile, "welperId" | "handle">,
): string {
  return profile.handle
    ? `/w/${profile.handle}`
    : `/welper/${profile.welperId}`;
}

/** Bare display URL printed on the card (no protocol — this is for humans). */
export function shareCardUrlText(
  profile: Pick<PublicWelperProfile, "welperId" | "handle">,
  host: string,
): string {
  return profile.handle ? host + profilePath(profile) : host;
}

/** Absolute QR target with the scan-specific src code. */
export function shareCardQrTarget(
  profile: Pick<PublicWelperProfile, "welperId" | "handle">,
  format: ShareCardFormat,
  origin: string,
): string {
  return `${origin}${profilePath(profile)}?src=${SHARE_CARD_QR_SRC[format]}`;
}

/* ------------------------------------------------------------------ */
/* Text-fitting helpers — long names must never collide with the frame */
/* ------------------------------------------------------------------ */

function ellipsize(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

/** Drop to the smaller size once the (already ellipsized) name gets long. */
function fitFontSize(text: string, base: number, small: number, threshold = 16): number {
  return text.length > threshold ? small : base;
}

/* ------------------------------------------------------------------ */
/* QR panel — server-side module matrix rendered as one SVG path       */
/* ------------------------------------------------------------------ */

/** Near-black ink for modules — matches the share-hub client QR. */
const QR_INK = INK;

/** One `M…h…v1h-…z` run per horizontal streak of dark modules — compact. */
function qrPathData(size: number, data: Uint8Array | number[]): string {
  const segments: string[] = [];
  for (let y = 0; y < size; y++) {
    let x = 0;
    while (x < size) {
      if (data[y * size + x]) {
        let run = 1;
        while (x + run < size && data[y * size + (x + run)]) run++;
        segments.push(`M${x} ${y}h${run}v1h-${run}z`);
        x += run;
      } else {
        x++;
      }
    }
  }
  return segments.join("");
}

/**
 * White rounded panel, QR at error-correction **H**, Welpco logomark centered
 * on a white chip (~19% of the code edge — occludes ~7% of modules, well
 * inside H's 30% recovery budget). The panel padding doubles as the quiet
 * zone. Everything is satori-friendly: one inline `<svg>` + a few divs.
 */
function QrPanel({ url, edge }: { url: string; edge: number }) {
  const qr = QRCode.create(url, { errorCorrectionLevel: "H" });
  const moduleCount = qr.modules.size;
  const path = qrPathData(moduleCount, qr.modules.data);

  // Quiet zone ≈ 4 modules on each side.
  const quiet = Math.max(12, Math.round((edge / (moduleCount + 8)) * 4));
  const inner = edge - quiet * 2;
  const chip = Math.round(inner * 0.26);
  const logo = Math.round(inner * 0.19);
  const chipOffset = Math.round((edge - chip) / 2);

  return (
    <div
      style={{
        display: "flex",
        width: `${edge}px`,
        height: `${edge}px`,
        padding: `${quiet}px`,
        backgroundColor: "#FFFFFF",
        borderRadius: `${Math.round(edge * 0.07)}px`,
        border: `1px solid ${CHIP_BORDER}`,
        position: "relative",
      }}
    >
      <svg width={inner} height={inner} viewBox={`0 0 ${moduleCount} ${moduleCount}`}>
        <path d={path} fill={QR_INK} />
      </svg>
      <div
        style={{
          position: "absolute",
          top: `${chipOffset}px`,
          left: `${chipOffset}px`,
          width: `${chip}px`,
          height: `${chip}px`,
          backgroundColor: "#FFFFFF",
          borderRadius: `${Math.round(chip * 0.22)}px`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Isotype size={logo} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Shared sub-blocks                                                   */
/* ------------------------------------------------------------------ */

function PhotoDisc({
  photoDataUri,
  name,
  size,
}: {
  photoDataUri: string | null;
  name: string;
  size: number;
}) {
  if (photoDataUri) {
    return (
      <img
        src={photoDataUri}
        width={size}
        height={size}
        style={{
          flexShrink: 0,
          width: `${size}px`,
          height: `${size}px`,
          borderRadius: "9999px",
          objectFit: "cover",
          border: `${Math.max(8, Math.round(size / 24))}px solid ${GRASS}`,
        }}
      />
    );
  }
  return (
    <div
      style={{
        flexShrink: 0,
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: "9999px",
        backgroundColor: GRASS,
        color: "#FFFFFF",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: `${Math.round(size * 0.4)}px`,
        fontWeight: 700,
      }}
    >
      {initialsFor(name)}
    </div>
  );
}

function Chips({
  chips,
  fontSize,
  align = "center",
}: {
  chips: string[];
  fontSize: number;
  align?: "center" | "start";
}) {
  if (chips.length === 0) return null;
  return (
    <div
      style={{
        display: "flex",
        gap: `${Math.round(fontSize * 0.5)}px`,
        flexWrap: "wrap",
        justifyContent: align === "center" ? "center" : "flex-start",
      }}
    >
      {chips.map((chip) => (
        <div
          key={chip}
          style={{
            display: "flex",
            padding: `${Math.round(fontSize * 0.35)}px ${Math.round(fontSize * 0.9)}px`,
            borderRadius: "9999px",
            backgroundColor: CHIP_BG,
            border: `1px solid ${CHIP_BORDER}`,
            color: CHIP_TEXT,
            fontSize: `${fontSize}px`,
            fontWeight: 600,
          }}
        >
          {ellipsize(chip, 24)}
        </div>
      ))}
    </div>
  );
}

/** Rating (only when ≥1 review) + verified badge (only when earned). */
function TrustRow({
  profile,
  fontSize,
  text,
  align = "center",
}: {
  profile: PublicWelperProfile;
  fontSize: number;
  text: CardText;
  align?: "center" | "start";
}) {
  const hasRating =
    typeof profile.averageRating === "number" &&
    profile.averageRating > 0 &&
    typeof profile.reviewCount === "number" &&
    profile.reviewCount >= 1;
  const verified = profile.verified === true;
  if (!hasRating && !verified) return null;
  const reviewLabel =
    profile.reviewCount === 1 ? text.reviewSingular : text.reviewPlural;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: align === "center" ? "center" : "flex-start",
        gap: `${Math.round(fontSize * 0.8)}px`,
        flexWrap: "wrap",
      }}
    >
      {hasRating && (
        <div style={{ display: "flex", alignItems: "center", gap: `${Math.round(fontSize * 0.35)}px` }}>
          <StarIcon size={Math.round(fontSize * 1.15)} />
          <div style={{ display: "flex", fontSize: `${fontSize}px`, fontWeight: 700, color: INK }}>
            {(profile.averageRating ?? 0).toFixed(1)}
          </div>
          <div style={{ display: "flex", fontSize: `${Math.round(fontSize * 0.92)}px`, color: MUTED }}>
            {`· ${profile.reviewCount} ${reviewLabel}`}
          </div>
        </div>
      )}
      {verified && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: `${Math.round(fontSize * 0.35)}px`,
            padding: `${Math.round(fontSize * 0.3)}px ${Math.round(fontSize * 0.7)}px`,
            borderRadius: "9999px",
            backgroundColor: CHIP_BG,
            border: `1px solid ${CHIP_BORDER}`,
          }}
        >
          <ShieldIcon size={Math.round(fontSize * 0.95)} />
          <div
            style={{
              display: "flex",
              fontSize: `${Math.round(fontSize * 0.85)}px`,
              fontWeight: 600,
              color: CHIP_TEXT,
            }}
          >
            {text.backgroundChecked}
          </div>
        </div>
      )}
    </div>
  );
}

/** Printed profile URL — carries the format's src code. */
function CardHeader({ profile, height }: { profile: PublicWelperProfile; height: number }) {
  const city = profile.serviceAreaInfo?.city?.trim();
  return (
    <div style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center" }}>
      <Wordmark height={height} />
      {city && <div style={{ display: "flex", color: CHIP_TEXT, fontSize: height * 0.56, fontWeight: 600 }}>
        {ellipsize(city, 24)}
      </div>}
    </div>
  );
}

interface CardContext {
  origin: string;
  host: string;
  text: CardText;
  /** Localizes an English taxonomy name for this card's language. */
  categoryName: (englishName: string) => string;
}

function BookingStrip({ profile, ctx, format }: {
  profile: PublicWelperProfile;
  ctx: CardContext;
  format: "story" | "square";
}) {
  const story = format === "story";
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between",
      backgroundColor: "#004B35", padding: "36px", borderRadius: "40px", width: "100%" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: "18px", width: "490px" }}>
        <div style={{ display: "flex", fontWeight: 700, color: "#FFFFFF", fontSize: story ? 54 : 46 }}>
          {ctx.text.scanToBook}
        </div>
        <div style={{ display: "flex", color: "#D8F2D5", fontSize: 28 }}>{ctx.text.tagline}</div>
        <div style={{ display: "flex", color: "#FFFFFF", fontSize: profile.handle ? 23 : 28, wordBreak: "break-all" }}>
          {shareCardUrlText(profile, ctx.host)}
        </div>
      </div>
      <QrPanel url={shareCardQrTarget(profile, format, ctx.origin)} edge={story ? 300 : 264} />
    </div>
  );
}

function storyCard(
  profile: PublicWelperProfile,
  photoDataUri: string | null,
  ctx: CardContext,
): ReactElement {
  const name = ellipsize(publicWelperDisplayName(profile), 28);
  const chips = categoryChipNames(profile, 3).map((n) => ctx.categoryName(n));

  return (
    <BrandFrame framePadding={32} cardRadius={44} cardPadding="80px 72px" arcSize={640}>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <CardHeader profile={profile} height={64} />

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "32px",
            maxWidth: "880px",
          }}
        >
          <PhotoDisc photoDataUri={photoDataUri} name={name} size={380} />
          <div
            style={{
              display: "flex",
              fontSize: `${fitFontSize(name, 84, 64)}px`,
              fontWeight: 700,
              color: INK,
              lineHeight: 1.1,
              textAlign: "center",
            }}
          >
            {name}
          </div>
          <Chips chips={chips} fontSize={32} />
          <TrustRow profile={profile} fontSize={36} text={ctx.text} />
        </div>
        <BookingStrip profile={profile} ctx={ctx} format="story" />
      </div>
    </BrandFrame>
  );
}

function squareCard(
  profile: PublicWelperProfile,
  photoDataUri: string | null,
  ctx: CardContext,
): ReactElement {
  const name = ellipsize(publicWelperDisplayName(profile), 26);
  const chips = categoryChipNames(profile, 3).map((n) => ctx.categoryName(n));

  return (
    <BrandFrame framePadding={28} cardRadius={40} cardPadding="56px 60px" arcSize={520}>
      <CardHeader profile={profile} height={52} />

      <div
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          gap: "48px",
        }}
      >
        <PhotoDisc photoDataUri={photoDataUri} name={name} size={280} />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "26px",
            maxWidth: "580px",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: `${fitFontSize(name, 68, 52)}px`,
              fontWeight: 700,
              color: INK,
              lineHeight: 1.1,
            }}
          >
            {name}
          </div>
          <Chips chips={chips} fontSize={28} align="start" />
          <TrustRow profile={profile} fontSize={30} text={ctx.text} align="start" />
        </div>
      </div>

      <BookingStrip profile={profile} ctx={ctx} format="square" />
    </BrandFrame>
  );
}

function landscapeCard(
  profile: PublicWelperProfile,
  photoDataUri: string | null,
  ctx: CardContext,
): ReactElement {
  const name = ellipsize(publicWelperDisplayName(profile), 26);
  const chips = categoryChipNames(profile, 3).map((n) => ctx.categoryName(n));

  return (
    <BrandFrame cardPadding="44px 56px">
      <div style={{ flex: 1, display: "flex", gap: "48px" }}>
        {/* Left — brand + identity + public link. */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
          }}
        >
          <CardHeader profile={profile} height={40} />

          <div style={{ flex: 1, display: "flex", alignItems: "center", gap: "44px" }}>
            <PhotoDisc photoDataUri={photoDataUri} name={name} size={200} />
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "18px",
                maxWidth: "460px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  fontSize: `${fitFontSize(name, 56, 40)}px`,
                  fontWeight: 700,
                  color: INK,
                  lineHeight: 1.1,
                }}
              >
                {name}
              </div>
              <Chips chips={chips} fontSize={24} align="start" />
              <TrustRow profile={profile} fontSize={26} text={ctx.text} align="start" />
            </div>
          </div>

          <div style={{ display: "flex", color: CHIP_TEXT, fontSize: 24 }}>
            {shareCardUrlText(profile, ctx.host)}
          </div>
        </div>

        {/* Right — QR side panel. */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "18px", flexShrink: 0, backgroundColor: "#004B35", padding: "24px", borderRadius: "32px",
          }}
        >
          <QrPanel url={shareCardQrTarget(profile, "landscape", ctx.origin)} edge={244} />
          <div style={{ display: "flex", fontSize: "22px", fontWeight: 700, color: "#FFFFFF" }}>
            {ctx.text.scanToBook}
          </div>
        </div>
      </div>
    </BrandFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

const LAYOUTS: Record<
  ShareCardFormat,
  (
    profile: PublicWelperProfile,
    photoDataUri: string | null,
    ctx: CardContext,
  ) => ReactElement
> = {
  story: storyCard,
  square: squareCard,
  landscape: landscapeCard,
};

export async function renderShareCard(
  profile: PublicWelperProfile,
  format: ShareCardFormat,
  options: {
    /** Request-derived origin, e.g. `https://welpco.com` — QR target + printed host. */
    origin: string;
    lang?: ShareCardLang;
    headers?: Record<string, string>;
  },
): Promise<ImageResponse> {
  const size = SHARE_CARD_SIZES[format];
  const responseInit = { ...size, headers: options.headers };
  const lang = options.lang ?? "en";
  const ctx: CardContext = {
    origin: options.origin,
    host: displayHost(options.origin),
    text: CARD_TEXT[lang],
    categoryName: (englishName) => shareCardCategoryName(englishName, lang),
  };
  const photoDataUri = await fetchPhotoDataUri(profile.profilePhotoUrl);
  return new ImageResponse(LAYOUTS[format](profile, photoDataUri, ctx), responseInit);
}

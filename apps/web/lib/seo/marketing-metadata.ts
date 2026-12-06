import type { Metadata } from "next";

const OG_IMAGE = {
  en: { path: "/og/og-image.png", alt: "Welpco — Local help. Real neighbours." },
  fr: {
    path: "/og/og-image-fr.png",
    alt: "Welpco — De l'aide locale. Des gens de confiance.",
  },
} as const;

function localePath(path: string, locale: "en" | "fr"): string {
  if (locale === "en") return path;
  return path === "/" ? "/fr" : `/fr${path}`;
}

/** Each language version is its own canonical page and names the other one. */
export function marketingAlternates(
  path: string,
  locale: string,
): NonNullable<Metadata["alternates"]> {
  const en = localePath(path, "en");
  const fr = localePath(path, "fr");
  return {
    canonical: locale === "fr" ? fr : en,
    languages: { en, fr, "x-default": en },
  };
}

/**
 * Metadata for one marketing page. `title` is the page's own name: the layout
 * template adds the site name, so a leading "Welpco — " is dropped.
 */
export function marketingPageMetadata({
  path,
  locale,
  title,
  description,
}: {
  path: string;
  locale: string;
  title: string;
  description: string;
}): Metadata {
  const lang = locale === "fr" ? "fr" : "en";
  const pageTitle = title.replace(/^Welpco\s+[—–-]\s+/, "");
  const fullTitle = `${pageTitle} — Welpco`;
  const og = OG_IMAGE[lang];
  return {
    title: pageTitle,
    description,
    alternates: marketingAlternates(path, lang),
    openGraph: {
      type: "website",
      siteName: "Welpco",
      title: fullTitle,
      description,
      url: localePath(path, lang),
      locale: lang === "fr" ? "fr_CA" : "en_US",
      images: [{ url: og.path, width: 1200, height: 630, alt: og.alt }],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      images: [og.path],
    },
  };
}

import type { Metadata } from "next";
import Link from "next/link";
import { MarketingLogo } from "@/components/features/marketing/shared/marketing-logo";

export const metadata: Metadata = {
  title: "Page not found — Welpco",
  robots: { index: false, follow: false },
};

const EVERGREEN = "#00492F";
const CREAM = "#FAF1E5";

const linkBase = {
  display: "inline-flex",
  alignItems: "center",
  minHeight: 48,
  padding: "0 24px",
  borderRadius: 999,
  fontSize: 16,
  fontWeight: 500,
  textDecoration: "none",
} as const;

/**
 * Site-wide 404. The address gives no reliable language, so the page speaks
 * both and offers a way home in each.
 */
export default function NotFound() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        background: "#ffffff",
        color: EVERGREEN,
      }}
    >
      <header style={{ padding: "20px 24px" }}>
        <Link href="/" aria-label="Welpco">
          <MarketingLogo height={32} />
        </Link>
      </header>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 20,
          width: "100%",
          maxWidth: 640,
          margin: "0 auto",
          padding: "24px 24px 96px",
        }}
      >
        <p style={{ margin: 0, fontSize: 14, letterSpacing: "0.12em" }}>404</p>
        <h1 style={{ margin: 0, fontSize: "clamp(32px, 6vw, 52px)", lineHeight: 1.1, fontWeight: 500 }}>
          That page isn’t here.
        </h1>
        <p style={{ margin: 0, fontSize: 18, lineHeight: 1.6 }}>
          The link may be broken or the page may have moved.
        </p>
        <p lang="fr" style={{ margin: 0, fontSize: 18, lineHeight: 1.6 }}>
          Cette page est introuvable. Le lien est peut-être brisé ou la page a été déplacée.
        </p>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 8 }}>
          <Link href="/" style={{ ...linkBase, background: EVERGREEN, color: CREAM }}>
            Back to home
          </Link>
          <Link
            href="/fr"
            lang="fr"
            style={{ ...linkBase, border: `1px solid ${EVERGREEN}`, color: EVERGREEN }}
          >
            Retour à l’accueil
          </Link>
        </div>
      </div>
    </main>
  );
}

import type { BlogLocale } from "./blog";

/** Fixed wording on the blog pages; the posts themselves are MDX files. */
export const BLOG_COPY = {
  en: {
    title: "Blog",
    description:
      "Notes from the team at Welpco — product, trust, and how we got here.",
    headline: "Notes from the team.",
    intro:
      "Why we’re building Welpco, what trust means in practice, and what we’ve decided to do differently.",
    posts: "Posts",
    empty: "No posts yet. Check back soon.",
    back: "Blog",
    more: "More posts",
    dateLocale: "en-CA",
    readTime: (minutes: number) => `${minutes} min read`,
  },
  fr: {
    title: "Blogue",
    description:
      "Les notes de l’équipe Welpco : le produit, la confiance et notre parcours.",
    headline: "Les notes de l’équipe.",
    intro:
      "Pourquoi nous bâtissons Welpco, ce que la confiance veut dire en pratique et ce que nous avons choisi de faire autrement.",
    posts: "Articles",
    empty: "Aucun article pour l’instant. Revenez bientôt.",
    back: "Blogue",
    more: "Autres articles",
    dateLocale: "fr-CA",
    readTime: (minutes: number) => `${minutes} min de lecture`,
  },
} as const;

export function blogLocale(locale: string): BlogLocale {
  return locale === "fr" ? "fr" : "en";
}

export function formatBlogDate(iso: string, locale: BlogLocale): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(
    BLOG_COPY[locale].dateLocale,
    { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" },
  );
}

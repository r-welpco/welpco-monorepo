import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Container } from "@welpco/ui/container";
import { Heading } from "@welpco/ui/heading";
import { Text } from "@welpco/ui/text";
import { Box } from "@welpco/ui/box";
import { Grid } from "@welpco/ui/grid";
import { getAllPosts } from "@/lib/blog";
import { BLOG_COPY, blogLocale, formatBlogDate } from "@/lib/blog-copy";
import { marketingPageMetadata } from "@/lib/seo/marketing-metadata";
import styles from "./blog.module.css";

/**
 * /blog — Direction D, warm community.
 *
 * Server component; reads the filesystem at build time. Cards are full-bleed
 * `<Link>`s with warm cream fill, warm soft-shadow chrome, and a sage
 * category pill. The post body is not loaded here — only the typed metadata.
 */

export async function generateMetadata(): Promise<Metadata> {
  const locale = blogLocale(await getLocale());
  const copy = BLOG_COPY[locale];
  return marketingPageMetadata({
    path: "/blog",
    locale,
    title: copy.title,
    description: copy.description,
  });
}

export default async function BlogIndexPage() {
  const locale = blogLocale(await getLocale());
  const copy = BLOG_COPY[locale];
  const posts = await getAllPosts(locale);

  return (
    <>
      {/* Hero strip */}
      <section className={styles.hero}>
        <Container size="3" px={{ initial: "4", sm: "6" }} py={{ initial: "7", md: "8" }}>
          <Heading
            as="h1"
            size={{ initial: "7", md: "8" }}
            weight="regular"
            className={styles.heroHeadline}
          >
            {copy.headline}
          </Heading>
          <Box style={{ maxWidth: "60ch" }} mt="4">
            <Text as="p" size={{ initial: "3", md: "4" }} color="gray" highContrast>
              {copy.intro}
            </Text>
          </Box>
        </Container>
      </section>

      {/* Post grid */}
      <section className={styles.list} aria-labelledby="blog-list-heading">
        <Container size="3" px={{ initial: "4", sm: "6" }} py={{ initial: "6", md: "8" }}>
          <span id="blog-list-heading" className={styles.srOnly}>
            {copy.posts}
          </span>
          {posts.length === 0 ? (
            <Box>
              <Text as="p" size="3" color="gray" highContrast>
                {copy.empty}
              </Text>
            </Box>
          ) : (
            <Grid columns={{ initial: "1", md: "2" }} gap={{ initial: "4", md: "6" }}>
              {posts.map((post) => (
                <Link
                  key={post.slug}
                  href={`/blog/${post.slug}`}
                  className={styles.card}
                >
                  <article>
                    <span className={styles.categoryPill}>{post.category}</span>
                    <Heading
                      as="h2"
                      size="5"
                      weight="medium"
                      mt="3"
                      className={styles.cardTitle}
                    >
                      {post.title}
                    </Heading>
                    <Box mt="2">
                      <Text size="3" color="gray" highContrast>
                        {post.excerpt}
                      </Text>
                    </Box>
                    <Box mt="4">
                      <Text size="1" color="gray" highContrast>
                        {post.author.name} · {formatBlogDate(post.publishedAt, locale)} ·{" "}
                        {copy.readTime(post.readingTimeMinutes)}
                      </Text>
                    </Box>
                  </article>
                </Link>
              ))}
            </Grid>
          )}
        </Container>
      </section>
    </>
  );
}

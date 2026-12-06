import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { notFound } from "next/navigation";
import { MDXRemote } from "next-mdx-remote/rsc";
import remarkGfm from "remark-gfm";
import { Container } from "@welpco/ui/container";
import { Heading } from "@welpco/ui/heading";
import { Text } from "@welpco/ui/text";
import { Box } from "@welpco/ui/box";
import { Grid } from "@welpco/ui/grid";
import { ChevronLeft } from "lucide-react";
import { getAllPosts, getPostBySlug, getRelatedPosts } from "@/lib/blog";
import { BLOG_COPY, blogLocale, formatBlogDate } from "@/lib/blog-copy";
import { marketingPageMetadata } from "@/lib/seo/marketing-metadata";
import { mdxComponents } from "@/components/features/marketing/mdx-components";
import indexStyles from "../blog.module.css";
import styles from "./post.module.css";

/**
 * /blog/[slug] — Direction D, warm community.
 *
 * Server component. Renders the post's MDX body via `<MDXRemote>` with the
 * Fraunces-serif typed component map. `remarkGfm` enables GFM (autolinks,
 * tables, strikethrough). All slugs are pre-rendered at build time via
 * `generateStaticParams`.
 */

interface RouteParams {
  slug: string;
}

interface PageProps {
  params: Promise<RouteParams>;
}

export async function generateStaticParams(): Promise<RouteParams[]> {
  const posts = await getAllPosts();
  return posts.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const locale = blogLocale(await getLocale());
  const post = await getPostBySlug(slug, locale);
  if (!post) {
    return { title: BLOG_COPY[locale].title };
  }
  const base = marketingPageMetadata({
    path: `/blog/${slug}`,
    locale,
    title: post.meta.title,
    description: post.meta.excerpt,
  });
  return {
    ...base,
    openGraph: {
      ...base.openGraph,
      type: "article",
      publishedTime: post.meta.publishedAt,
      authors: [post.meta.author.name],
    },
  };
}

export default async function BlogPostPage({ params }: PageProps) {
  const { slug } = await params;
  const locale = blogLocale(await getLocale());
  const copy = BLOG_COPY[locale];
  const post = await getPostBySlug(slug, locale);
  if (!post) notFound();

  const related = await getRelatedPosts(slug, 2, locale);

  return (
    <>
      <article className={styles.article}>
        <Container size="2" px={{ initial: "4", sm: "6" }} py={{ initial: "6", md: "8" }}>
          {/* Back link */}
          <Box mb="6">
            <Link href="/blog" className={styles.backLink}>
              <ChevronLeft aria-hidden="true" width={16} height={16} strokeWidth={1.5} />
              <span>{copy.back}</span>
            </Link>
          </Box>

          <span className={styles.categoryPill}>{post.meta.category}</span>
          <Heading
            as="h1"
            size={{ initial: "7", md: "8" }}
            weight="regular"
            mt="3"
            className={styles.title}
          >
            {post.meta.title}
          </Heading>

          <Box mt="4">
            <Text size="1" color="gray" highContrast className={styles.byline}>
              {post.meta.author.name} · {formatBlogDate(post.meta.publishedAt, locale)} ·{" "}
              {copy.readTime(post.meta.readingTimeMinutes)}
            </Text>
          </Box>

          <Box className={styles.rule} aria-hidden="true" />

          <Box className={styles.content}>
            <MDXRemote
              source={post.content}
              components={mdxComponents}
              options={{
                mdxOptions: {
                  remarkPlugins: [remarkGfm],
                },
              }}
            />
          </Box>

          <Box className={styles.rule} aria-hidden="true" />

          {/* More posts */}
          {related.length > 0 && (
            <Box mt="6">
              <span className={styles.morePostsLabel}>{copy.more}</span>
              <Box mt="4">
                <Grid columns={{ initial: "1", sm: "2" }} gap="4">
                  {related.map((post) => (
                    <Link
                      key={post.slug}
                      href={`/blog/${post.slug}`}
                      className={indexStyles.card}
                    >
                      <article>
                        <span className={indexStyles.categoryPill}>
                          {post.category}
                        </span>
                        <Heading
                          as="h2"
                          size="4"
                          weight="medium"
                          mt="3"
                          className={indexStyles.cardTitle}
                        >
                          {post.title}
                        </Heading>
                        <Box mt="2">
                          <Text size="2" color="gray" highContrast>
                            {post.excerpt}
                          </Text>
                        </Box>
                      </article>
                    </Link>
                  ))}
                </Grid>
              </Box>
            </Box>
          )}
        </Container>
      </article>
    </>
  );
}

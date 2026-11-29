import { Badge, Card, Flex, Grid, Heading, Text } from "@welpco/ui";
import Link from "next/link";
import { AdminPageHeader } from "@/components/admin-page-header";
import styles from "./reports.module.css";

export const dynamic = "force-dynamic";

interface ReportLink {
  title: string;
  /** The question the report answers, in one sentence. */
  description: string;
  href: string;
  /** What you get: a table with CSV download, an Excel file, a map, etc. */
  output: string;
}

const SECTIONS: { title: string; description: string; reports: ReportLink[] }[] = [
  {
    title: "Finance",
    description: "Money in, money out, and what accounting asks for.",
    reports: [
      {
        title: "Revenue and tax summary",
        description: "How much customers paid each month, and how it splits into tax, commission, Stripe fees and refunds.",
        href: "/reports/operations/revenue",
        output: "Table + CSV",
      },
      {
        title: "Welper annual records",
        description: "Each welper's recorded earnings and transfers for a calendar year, for your accounting provider.",
        href: "/reports/welper-annual",
        output: "Excel file",
      },
    ],
  },
  {
    title: "Bookings and demand",
    description: "Where requests turn into paid jobs, and where they are lost.",
    reports: [
      {
        title: "Booking funnel and outcomes",
        description: "How many requests are accepted, completed and paid, and how many are declined, cancelled or no-shows.",
        href: "/reports/operations/booking-funnel",
        output: "Table + CSV",
      },
      {
        title: "Supply versus demand",
        description: "Which cities and categories have requests but too few welpers, to show where to recruit.",
        href: "/reports/operations/supply-demand",
        output: "Table + CSV",
      },
    ],
  },
  {
    title: "Welpers",
    description: "Who is joining, who is ready, and who is reliable.",
    reports: [
      {
        title: "Welper onboarding funnel",
        description: "How many new welpers reach each setup step, with the list of who is stuck and on what.",
        href: "/reports/operations/welper-onboarding",
        output: "Table + CSV",
      },
      {
        title: "Welper reliability scorecard",
        description: "Each welper's acceptance rate, response time, cancellations, disputes, rating and earnings.",
        href: "/reports/operations/welper-reliability",
        output: "Table + CSV",
      },
      {
        title: "Welper distribution",
        description: "Where ready and in-progress welpers are, by city and province.",
        href: "/reports/welper-distribution",
        output: "Map + table",
      },
    ],
  },
  {
    title: "Traffic and email",
    description: "Who visits the site and what we send them.",
    reports: [
      {
        title: "Web analytics",
        description: "Visitors, pageviews, top pages, referrers, countries and devices on the marketing site.",
        href: "/reports/web-analytics",
        output: "Charts",
      },
      {
        title: "Sent emails",
        description: "Transactional emails sent through Resend, with delivery status and a preview of each.",
        href: "/reports/emails",
        output: "List",
      },
    ],
  },
];

export default function AdminReportsPage() {
  return (
    <Flex direction="column" gap="6">
      <AdminPageHeader title="Reports" description="Pick a report by the question you need answered." />

      {SECTIONS.map((section) => (
        <Flex asChild direction="column" gap="3" key={section.title}>
          <section aria-labelledby={`reports-${section.title}`}>
            <Flex direction="column" gap="1">
              <Heading as="h2" size="4" id={`reports-${section.title}`}>
                {section.title}
              </Heading>
              <Text size="2" color="gray">
                {section.description}
              </Text>
            </Flex>
            <Grid columns={{ initial: "1", sm: "2", lg: "3" }} gap="3">
              {section.reports.map((report) => (
                <Link key={report.href} href={report.href} className={styles.cardLink}>
                  <Card size="2" className={styles.card}>
                    <Flex direction="column" gap="2">
                      <Text size="3" weight="bold">
                        {report.title}
                      </Text>
                      <Text size="2" color="gray">
                        {report.description}
                      </Text>
                    </Flex>
                    <Flex justify="between" align="center" gap="2">
                      <Badge color="gray" variant="soft">
                        {report.output}
                      </Badge>
                      <Text size="2" weight="medium" className={styles.open} aria-hidden>
                        Open →
                      </Text>
                    </Flex>
                  </Card>
                </Link>
              ))}
            </Grid>
          </section>
        </Flex>
      ))}
    </Flex>
  );
}

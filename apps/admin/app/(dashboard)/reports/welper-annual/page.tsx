import { AdminPageHeader } from '@/components/admin-page-header';
import { WelperAnnualExport } from './welper-annual-export';

export const metadata = { title: "Welper annual records" };

export const dynamic = 'force-dynamic';

export default async function WelperAnnualReportPage({ searchParams }: { searchParams: Promise<{ year?: string; activeOnly?: string }> }) {
  const year = Number(new Intl.DateTimeFormat('en-CA', { year: 'numeric', timeZone: 'America/Toronto' }).format(new Date()));
  const query = await searchParams;
  const selected = Number(query.year);
  const initialYear = Number.isInteger(selected) && selected >= 2000 && selected <= year ? selected : year;
  return <>
    <AdminPageHeader title="Welper annual records" description="Download existing Welper information and financial records for your accounting provider." />
    <WelperAnnualExport key={initialYear + String(query.activeOnly)} currentYear={year} initialYear={initialYear} initialActive={query.activeOnly === "true"} />
  </>;
}

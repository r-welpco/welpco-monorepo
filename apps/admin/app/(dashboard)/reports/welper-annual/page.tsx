import { AdminPageHeader } from '@/components/admin-page-header';
import { WelperAnnualExport } from './welper-annual-export';

export const dynamic = 'force-dynamic';

export default function WelperAnnualReportPage() {
  const year = Number(new Intl.DateTimeFormat('en-CA', { year: 'numeric', timeZone: 'America/Toronto' }).format(new Date()));
  return <>
    <AdminPageHeader title="Welper annual records" description="Download existing Welper information and financial records for your accounting provider." />
    <WelperAnnualExport currentYear={year} />
  </>;
}

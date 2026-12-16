'use client';

import { useState } from 'react';
import { Button, Card, Flex, Text } from '@welpco/ui';
import { AdminErrorCallout, AdminInfoCallout, AdminWarningCallout } from '@/components/admin-callout';
import { nativeInputProps } from '@/components/native-form-field';
import { getAccessToken } from '@/lib/api/get-token';

export function WelperAnnualExport({ currentYear, initialYear, initialActive }: { currentYear: number; initialYear: number; initialActive: boolean }) {
  const [year, setYear] = useState(initialYear);
  const [activeOnly, setActiveOnly] = useState(initialActive);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function download() {
    setError(null); setLoading(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Not authenticated. Please sign in again.');
      const params = new URLSearchParams({ year: String(year), activeOnly: String(activeOnly) });
      window.history.replaceState(null, "", "?" + params);
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000'}/api/admin/reports/welper-annual/export?${params}`, {
        headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message || `Export failed (${response.status})`);
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url; link.download = `welpco-welper-annual-${year}.xlsx`;
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) { setError(err instanceof Error ? err.message : 'Export failed'); }
    finally { setLoading(false); }
  }
  return <Card size="3"><Flex direction="column" gap="4">
    <AdminWarningCallout message="Supporting records only, not a filing-ready T4A. Legal names, full mailing addresses and SIN/business tax identifiers are not stored here and must be verified or collected separately." />
    <AdminInfoCallout message="Excel includes a Welper summary, booking details and an explanation sheet. Earnings use customer payment-release year; transferred amounts use recorded batch execution year, in Toronto time. Batch dates can change on retries and are not verified Stripe transfer or bank payment dates. Refund/recovery figures are cumulative as of export. No Stripe lookup is performed." />
    <form onSubmit={event => { event.preventDefault(); void download(); }}>
      <Flex direction="column" gap="3" align="start">
        <label htmlFor="welper-report-year">Calendar year</label>
        <input {...nativeInputProps()} id="welper-report-year" type="number" min={2000} max={currentYear} step={1} required
          value={year} disabled={loading} onChange={event => setYear(Number(event.target.value))} />
        <label><input type="checkbox" checked={activeOnly} disabled={loading} onChange={event => setActiveOnly(event.target.checked)} /> Currently active accounts only</label>
        <Text size="2" color="gray">All account statuses are included by default. An inactive Welper may still require tax reporting.</Text>
        {activeOnly && <AdminWarningCallout message="Active-only filtering may exclude recipients who were paid during the year. Do not use this filter as a tax-reporting eligibility rule." />}
        {year === currentYear && <Text size="2" color="gray">The current calendar year is not yet complete.</Text>}
        {error && <AdminErrorCallout message={error} />}
        <Button type="submit" disabled={loading || !Number.isInteger(year) || year < 2000 || year > currentYear}>{loading ? 'Preparing Excel…' : 'Download Excel (.xlsx)'}</Button>
      </Flex>
    </form>
    <Text size="2" color="gray">This file contains personal and financial information. Share it only through your accounting provider’s approved secure channel.</Text>
  </Flex></Card>;
}

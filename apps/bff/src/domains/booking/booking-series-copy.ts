/** In-app, push and email wording for recurring bookings. */

export type SeriesNoticeKind =
  | 'series_dates_left_out'
  | 'series_visit_skipped'
  | 'series_stopped'
  | 'series_ended_missed'
  | 'series_confirm_needed'
  | 'series_not_confirmed'
  | 'series_rate_changed';

export interface SeriesNoticeVars {
  /** The other person's name. */
  name?: string;
  /** One date, or several joined with commas, already formatted. */
  dates?: string;
  rate?: string;
}

type Locale = 'en' | 'fr';

export function formatSeriesDate(date: string, locale: Locale): string {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return new Intl.DateTimeFormat(locale === 'fr' ? 'fr-CA' : 'en-CA', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1)));
}

export function seriesNoticeCopy(
  kind: SeriesNoticeKind,
  locale: Locale,
  vars: SeriesNoticeVars,
): { title: string; body: string } {
  const name = vars.name;
  const dates = vars.dates ?? '';
  if (locale === 'fr') {
    switch (kind) {
      case 'series_dates_left_out':
        return {
          title: 'Certaines dates ne sont pas incluses',
          body: `${name ?? 'Votre Welper'} a accepté votre réservation récurrente, sauf : ${dates}.`,
        };
      case 'series_visit_skipped':
        return {
          title: "Une visite n'a pas pu être réservée",
          body: `La visite du ${dates} n'a pas été ajoutée à votre réservation récurrente. Les autres visites continuent.`,
        };
      case 'series_stopped':
        return {
          title: 'La réservation récurrente est terminée',
          body: `${name ?? "L'autre personne"} a mis fin à la réservation récurrente. Aucune nouvelle visite ne sera créée.`,
        };
      case 'series_ended_missed':
        return {
          title: 'Votre réservation récurrente est terminée',
          body: "Deux visites de suite n'ont pas eu lieu, alors la série a pris fin. Vous pouvez en créer une nouvelle en tout temps.",
        };
      case 'series_confirm_needed':
        return {
          title: 'Garder votre réservation récurrente?',
          body: `Confirmez d'ici le ${dates} pour que vos visites${name ? ` avec ${name}` : ''} continuent.`,
        };
      case 'series_not_confirmed':
        return {
          title: 'Votre réservation récurrente est terminée',
          body: "La série n'a pas été confirmée, alors aucune nouvelle visite ne sera créée.",
        };
      case 'series_rate_changed':
        return {
          title: 'Nouveau tarif pour votre réservation récurrente',
          body: `Le tarif${name ? ` de ${name}` : ''} est maintenant de ${vars.rate ?? ''} $ l'heure à partir du ${dates}. Vous pouvez mettre fin à la série en tout temps.`,
        };
    }
  }
  switch (kind) {
    case 'series_dates_left_out':
      return {
        title: 'Some dates are not included',
        body: `${name ?? 'Your Welper'} accepted your recurring booking, except for: ${dates}.`,
      };
    case 'series_visit_skipped':
      return {
        title: 'A visit could not be booked',
        body: `The visit on ${dates} was not added to your recurring booking. The other visits continue.`,
      };
    case 'series_stopped':
      return {
        title: 'The recurring booking has ended',
        body: `${name ?? 'The other person'} stopped the recurring booking. No new visits will be created.`,
      };
    case 'series_ended_missed':
      return {
        title: 'Your recurring booking has ended',
        body: 'Two visits in a row did not take place, so the series has ended. You can start a new one at any time.',
      };
    case 'series_confirm_needed':
      return {
        title: 'Keep your recurring booking?',
        body: `Confirm by ${dates} to keep your visits${name ? ` with ${name}` : ''} going.`,
      };
    case 'series_not_confirmed':
      return {
        title: 'Your recurring booking has ended',
        body: 'The series was not confirmed, so no new visits will be created.',
      };
    case 'series_rate_changed':
      return {
        title: 'New rate for your recurring booking',
        body: `${name ? `${name}'s rate` : 'The rate'} is now $${vars.rate ?? ''} per hour from ${dates}. You can stop the series at any time.`,
      };
  }
}

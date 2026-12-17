import { emailSummary, escapeHtml, wrapEmail } from "../layout";
import { btnStyle, h1Style, mutedStyle, pStyle } from "../styles";
import type { EmailLocale } from "../types";

export type PaymentEmailType =
  | "payment_captured_customer"
  | "payment_captured_welper"
  | "payment_failed"
  | "payment_refund";

export interface PaymentEmailVariables {
  amount?: string;
  currency?: string;
  bookingUrl?: string;
  updatePaymentUrl?: string;
  failureReason?: string;
  firstName?: string;
}

export type PaymentNotificationCopy = {
  title: string;
  body: string;
};

function isFr(locale?: EmailLocale): boolean {
  return locale === "fr";
}

function greeting(firstName: string | undefined, locale: EmailLocale): string {
  const safe = firstName?.trim() ? escapeHtml(firstName.trim()) : null;
  if (locale === "fr") {
    return safe ? `Bonjour ${safe},` : "Bonjour,";
  }
  return safe ? `Hello ${safe},` : "Hello,";
}

function thanks(locale: EmailLocale): string {
  return isFr(locale) ? "Merci,<br>L\u2019équipe Welpco" : "Thank you,<br>The Welpco Team";
}

export function getPaymentEmailSubject(type: PaymentEmailType, locale: EmailLocale = "en"): string {
  const fr = isFr(locale);
  switch (type) {
    case "payment_captured_customer":
      return fr ? "Paiement reçu pour votre réservation" : "Payment received for your booking";
    case "payment_captured_welper":
      return fr ? "Versement en cours" : "Payout queued";
    case "payment_failed":
      return fr ? "Problème de paiement avec votre réservation" : "Payment issue with your booking";
    case "payment_refund":
      return fr ? "Remboursement émis" : "Refund issued";
    default:
      return fr ? "Mise à jour de paiement – Welpco" : "Payment update – Welpco";
  }
}

export function getPaymentNotificationCopy(
  type: PaymentEmailType,
  locale: EmailLocale = "en",
  variables: PaymentEmailVariables = {},
): PaymentNotificationCopy {
  const fr = isFr(locale);
  const amount = variables.amount ?? "";
  const currency = (variables.currency ?? "CAD").toUpperCase();
  const amountLabel = amount ? `${amount} ${currency}` : "";

  switch (type) {
    case "payment_captured_customer":
      return {
        title: fr ? "Paiement reçu" : "Payment received",
        body: fr
          ? "Votre paiement a bien été reçu pour votre réservation Welpco. Le paiement sera traité conformément au fonctionnement de la plateforme."
          : "Your payment has been received for your Welpco booking. The payment will be processed according to how the platform works.",
      };
    case "payment_captured_welper":
      return {
        title: fr ? "Versement en cours" : "Payout queued",
        body: fr
          ? `${amountLabel} d\u2019une récente réservation sera versé sur votre compte Stripe Connect le prochain lundi admissible (au moins 24 heures après la libération du paiement).`
          : `${amountLabel} from a recent booking will be transferred to your Stripe Connect account on the next eligible Monday (at least 24 hours after payment is released).`,
      };
    case "payment_failed": {
      return {
        title: fr ? "Problème de paiement" : "Payment issue",
        body: fr
          ? "Nous n\u2019avons pas été en mesure de traiter le paiement lié à votre réservation Welpco. Veuillez mettre à jour vos informations de paiement afin que votre réservation puisse continuer."
          : "We were unable to process the payment for your Welpco booking. Please update your payment information so your booking can continue.",
      };
    }
    case "payment_refund":
      return {
        title: fr ? "Remboursement émis" : "Refund issued",
        body: fr
          ? `Un remboursement de ${amountLabel} a été émis pour votre réservation. Il peut prendre quelques jours ouvrables avant d\u2019apparaître sur votre relevé.`
          : `A refund of ${amountLabel} was issued for your booking. It can take a few business days to appear on your statement.`,
      };
    default:
      return {
        title: fr ? "Mise à jour de paiement" : "Payment update",
        body: fr ? "Vous avez une mise à jour de paiement." : "You have a payment update.",
      };
  }
}

export function getPaymentEmailHtml(params: {
  type: PaymentEmailType;
  variables: PaymentEmailVariables;
  locale?: EmailLocale;
  publicAppUrl?: string;
}): string {
  const locale = params.locale ?? "en";
  const fr = isFr(locale);
  const v = params.variables;
  const type = params.type;
  const title = getPaymentEmailSubject(type, locale);
  const bookingUrl = v.bookingUrl ?? "#";
  const updatePaymentUrl = v.updatePaymentUrl || bookingUrl;

  // Both capture and refund events provide amounts in major currency units.
  const currency = v.currency?.trim().toUpperCase() || "CAD";
  const amount = v.amount?.trim();
  const formatted = amount && /^\d+(?:\.\d{1,2})?$/.test(amount) && /^[A-Z]{3}$/.test(currency)
    ? new Intl.NumberFormat(fr ? "fr-CA" : "en-CA", {
        style: "currency", currency, currencyDisplay: "code",
      }).format(Number(amount))
    : "";
  const amountCard = (label: string) => formatted ? emailSummary(formatted, label) : "";
  let preview: string | undefined;
  let content: string;
  switch (type) {
    case "payment_captured_customer":
      preview = fr ? "Consultez les détails de votre paiement dans votre réservation." : "View the payment details in your booking.";
      content = `
<h1 style="${h1Style}">${fr ? "Paiement reçu" : "Payment received"}</h1>
<p style="${pStyle}">${greeting(v.firstName, locale)}<br>${fr
        ? "Nous avons reçu le paiement de votre réservation."
        : "We received your booking payment."}</p>
${amountCard(fr ? "Montant payé" : "Amount paid")}
<p style="margin-top: 20px;"><a href="${escapeHtml(bookingUrl)}" style="${btnStyle}">${fr ? "Voir ma réservation" : "View my booking"}</a></p>
<p style="${mutedStyle}">${thanks(locale)}</p>`;
      break;
    case "payment_failed":
      preview = fr ? "Vérifiez votre mode de paiement pour poursuivre la réservation." : "Check your payment method to keep your booking on track.";
      content = `
<h1 style="${h1Style}">${fr ? "Paiement à vérifier" : "Payment needs attention"}</h1>
<p style="${pStyle}">${greeting(v.firstName, locale)}<br>${fr
        ? "Nous n’avons pas pu traiter votre paiement. Mettez à jour votre mode de paiement pour poursuivre la réservation."
        : "We couldn’t process your payment. Update your payment method so your booking can continue."}</p>
${v.failureReason?.trim()
  ? `<p style="${pStyle}"><strong>${fr ? "Détail" : "Detail"}:</strong> ${escapeHtml(v.failureReason.trim())}</p>`
  : ""}
<p style="margin-top: 20px;"><a href="${escapeHtml(updatePaymentUrl)}" style="${btnStyle}">${fr ? "Modifier mon mode de paiement" : "Update payment method"}</a></p>
<p style="${mutedStyle}">${thanks(locale)}</p>`;
      break;
    case "payment_captured_welper":
      preview = fr ? "Consultez le montant et le calendrier de votre versement." : "See your earnings and when your payout will be sent.";
      content = `
<h1 style="${h1Style}">${fr ? "Versement en attente" : "Payout queued"}</h1>
<p style="${pStyle}">${greeting(v.firstName, locale)}<br>${fr
        ? "Votre versement sera envoyé à votre compte Stripe Connect le prochain lundi admissible, au moins 24 heures après la libération du paiement."
        : "We’ll send your payout to Stripe Connect on the next eligible Monday, at least 24 hours after payment is released."}</p>
${amountCard(fr ? "Revenu net pour ce service" : "Net earnings for this job")}
<p style="margin-top: 20px;"><a href="${escapeHtml(bookingUrl)}" style="${btnStyle}">${fr ? "Voir la réservation" : "View booking"}</a></p>
<p style="${mutedStyle}">${thanks(locale)}</p>`;
      break;
    case "payment_refund":
      preview = fr ? "Le remboursement peut prendre quelques jours ouvrables." : "Your refund may take a few business days to appear.";
      content = `
<h1 style="${h1Style}">${fr ? "Remboursement émis" : "Refund issued"}</h1>
<p style="${pStyle}">${greeting(v.firstName, locale)}<br>${fr
        ? "Nous avons émis un remboursement pour votre réservation. Il peut prendre quelques jours ouvrables avant d’apparaître sur votre relevé."
        : "We issued a refund for your booking. It may take a few business days to appear on your statement."}</p>
${amountCard(fr ? "Montant remboursé" : "Amount refunded")}
<p style="margin-top: 20px;"><a href="${escapeHtml(bookingUrl)}" style="${btnStyle}">${fr ? "Voir ma réservation" : "View my booking"}</a></p>
<p style="${mutedStyle}">${thanks(locale)}</p>`;
      break;
    default: {
      const copy = getPaymentNotificationCopy(type, locale, v);
      content = `
<h1 style="${h1Style}">${escapeHtml(copy.title)}</h1>
<p style="${pStyle}">${greeting(v.firstName, locale)}</p>
<p style="${pStyle}">${escapeHtml(copy.body)}</p>
<p style="margin-top: 20px;"><a href="${escapeHtml(bookingUrl)}" style="${btnStyle}">${fr ? "Ouvrir la réservation" : "Open booking"}</a></p>
<p style="${mutedStyle}">${thanks(locale)}</p>`;
    }
  }

  return wrapEmail({
    content,
    locale,
    documentTitle: title,
    preview,
    publicAppUrl: params.publicAppUrl,
  });
}

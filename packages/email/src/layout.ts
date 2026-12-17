import {
  bgBody,
  bgCard,
  borderLight,
  brandGreen,
  textMuted,
  textPrimary,
  tint,
} from "./styles";
import type { EmailLocale, WrapEmailOptions } from "./types";

const footerCopy: Record<EmailLocale, { questions: string; rights: string }> = {
  en: {
    questions: "Questions? Contact us at",
    rights: "&copy; Welpco. All rights reserved.",
  },
  fr: {
    questions: "Des questions\u00a0? Contactez-nous \u00e0",
    rights: "&copy; Welpco. Tous droits r\u00e9serv\u00e9s.",
  },
};

export function resolvePublicAppUrl(explicit?: string): string {
  const raw = explicit ?? process.env.PUBLIC_APP_URL ?? "";
  return raw.replace(/\/$/, "");
}

export function getLogoHtml(publicAppUrl?: string): string {
  const baseUrl = resolvePublicAppUrl(publicAppUrl);
  const logoUrl = baseUrl ? `${baseUrl}/logos/logo-green.png` : "";
  if (logoUrl) {
    return `<img src="${escapeHtml(logoUrl)}" alt="Welpco" width="116" border="0" style="display:block; max-width:116px; height:auto; outline:none; text-decoration:none;" />`;
  }
  return `<span style="font-size:1.5rem; font-weight:700; color:${brandGreen};">Welpco</span>`;
}

/** Each line is plain text. The second row is optional for undated requests. */
export function emailSummary(title: string, subtitle?: string, date?: string, time?: string) {
  const heading = `font-size:18px;line-height:25px;color:${brandGreen};font-weight:700;`;
  return `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${tint};border-radius:14px;table-layout:fixed;color:${brandGreen};">
  <tr><td style="padding:16px 18px;">
    <strong style="${heading}">${escapeHtml(title)}</strong>
    ${subtitle ? `<br>${escapeHtml(subtitle)}` : ""}
    ${date || time ? `<div style="border-top:1px solid #d3e6d7;margin-top:12px;padding-top:12px;">
      ${date ? `<strong style="${heading}">${escapeHtml(date)}</strong>` : ""}
      ${date && time ? "<br>" : ""}${escapeHtml(time ?? "")}
    </div>` : ""}
  </td></tr>
</table>`;
}

export function wrapEmail(options: WrapEmailOptions): string {
  const { content, locale, documentTitle, publicAppUrl, badge, preview } = options;
  const footer = footerCopy[locale];

  return `<!DOCTYPE html>
<html lang="${locale}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(documentTitle)}</title>
</head>
<body style="margin:0;padding:0;background-color:${bgBody};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;font-size:16px;line-height:24px;color:${textPrimary};">
  <div aria-hidden="true" style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escapeHtml(preview || documentTitle)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${bgBody}" style="table-layout:fixed;">
    <tr><td align="center" style="padding:16px 12px;">
      <!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${bgCard}" style="max-width:560px;table-layout:fixed;border-radius:18px;border:1px solid ${borderLight};">
        <tr><td style="padding:12px 20px 14px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr><td width="116">${getLogoHtml(publicAppUrl)}</td>
              ${badge ? `<td align="right" style="padding-left:6px;"><span style="display:inline-block;border-radius:24px;background:#e5f4eb;color:${brandGreen};padding:5px 10px;font-size:13px;line-height:18px;font-weight:600;">${escapeHtml(badge)}</span></td>` : ""}
            </tr>
          </table>
        </td></tr>
        <tr><td align="left" style="padding:0 20px 22px;overflow-wrap:anywhere;word-wrap:break-word;">
          ${content}
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
      <p style="margin:16px 0 0;font-size:13px;line-height:20px;color:${textMuted};">
        ${footer.questions} <a href="mailto:support@welpco.com" style="color:${brandGreen};text-decoration:underline;">support@welpco.com</a><br>
        ${footer.rights}
      </p>
    </td></tr>
  </table>
</body>
</html>`;
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Plain-text alternative for our own templates. Keep button destinations and paragraph breaks. */
export function stripHtml(html: string): string {
  return html
    .replace(/<head>.*?<\/head>/gis, "")
    .replace(/<div aria-hidden="true"[^>]*>.*?<\/div>/gis, "")
    .replace(/<a href="(https?:\/\/[^"]+)"[^>]*>(.*?)<\/a>/gis,
      (_, url: string, label: string) => label === url ? label : `${label} (${url})`)
    .replace(/<br\s*\/?>|<\/(?:div|td|li|h[12])>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&copy;/g, "©")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

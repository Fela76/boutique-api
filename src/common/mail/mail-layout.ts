import type { MailMessage } from './mail.port';

/** Ce que les e-mails montrent de la boutique : son nom, son logo, comment la joindre. */
export interface MailBranding {
  nom: string;
  logoUrl: string | null;
  telephone: string | null;
}

// Couleurs de l'application (jetons de globals.css) : un e-mail ne peut pas lire le CSS du web.
const COLORS = {
  background: '#fcfbf8',
  card: '#ffffff',
  text: '#1f2241',
  muted: '#8a8597',
  border: '#ece7df',
  primary: '#262a4f',
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Un logo gardé dans la base (data:) ne s'affiche pas dans un e-mail : seul un lien https compte. */
function logoOf(branding: MailBranding): string {
  if (branding.logoUrl === null || !branding.logoUrl.startsWith('https://')) {
    return '';
  }
  return `<img src="${escapeHtml(branding.logoUrl)}" alt="" height="40" style="display:block;margin:0 auto 8px;max-height:40px;">`;
}

export interface MailBody {
  subject: string;
  /** Paragraphes de texte simple ; jamais de HTML. */
  paragraphs: string[];
  /** Un code ou un bouton, mis en avant. */
  highlight?:
    | { kind: 'code'; value: string }
    | { kind: 'link'; label: string; url: string };
  /** Dernière phrase, plus discrète. */
  footnote?: string;
}

/** Met en page un e-mail simple, lisible sur téléphone, avec sa version texte. */
export function renderMail(
  to: string,
  branding: MailBranding,
  body: MailBody,
): MailMessage {
  const contact =
    branding.telephone === null
      ? ''
      : `Pour nous joindre : ${branding.telephone}`;
  const textParts = [
    branding.nom,
    '',
    ...body.paragraphs.flatMap((paragraph) => [paragraph, '']),
  ];
  if (body.highlight?.kind === 'code') textParts.push(body.highlight.value, '');
  if (body.highlight?.kind === 'link') {
    textParts.push(`${body.highlight.label} : ${body.highlight.url}`, '');
  }
  if (body.footnote !== undefined) textParts.push(body.footnote, '');
  if (contact !== '') textParts.push(contact);

  const paragraphs = body.paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 14px;font-size:16px;line-height:1.5;">${escapeHtml(paragraph)}</p>`,
    )
    .join('');
  let highlight = '';
  if (body.highlight?.kind === 'code') {
    highlight = `<p style="margin:18px 0;text-align:center;font-size:32px;font-weight:700;letter-spacing:8px;color:${COLORS.primary};">${escapeHtml(body.highlight.value)}</p>`;
  } else if (body.highlight?.kind === 'link') {
    highlight = `<p style="margin:22px 0;text-align:center;"><a href="${escapeHtml(body.highlight.url)}" style="display:inline-block;padding:14px 24px;border-radius:10px;background:${COLORS.primary};color:#ffffff;font-size:16px;font-weight:600;text-decoration:none;">${escapeHtml(body.highlight.label)}</a></p><p style="margin:0 0 14px;font-size:13px;color:${COLORS.muted};word-break:break-all;">${escapeHtml(body.highlight.url)}</p>`;
  }
  const footnote =
    body.footnote === undefined
      ? ''
      : `<p style="margin:14px 0 0;font-size:13px;line-height:1.5;color:${COLORS.muted};">${escapeHtml(body.footnote)}</p>`;
  const contactHtml =
    contact === ''
      ? ''
      : `<p style="margin:6px 0 0;font-size:13px;color:${COLORS.muted};">${escapeHtml(contact)}</p>`;

  const html = `<!doctype html><html lang="fr"><body style="margin:0;padding:16px;background:${COLORS.background};font-family:Arial,Helvetica,sans-serif;color:${COLORS.text};"><div style="max-width:480px;margin:0 auto;"><div style="text-align:center;padding:8px 0 16px;">${logoOf(branding)}<strong style="font-size:18px;">${escapeHtml(branding.nom)}</strong></div><div style="background:${COLORS.card};border:1px solid ${COLORS.border};border-radius:14px;padding:22px;">${paragraphs}${highlight}${footnote}</div>${contactHtml}</div></body></html>`;

  return { to, subject: body.subject, text: textParts.join('\n'), html };
}

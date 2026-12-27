import { renderMail, type MailBranding } from './mail-layout';
import type { MailMessage } from './mail.port';

/** Code à 6 chiffres envoyé à la nouvelle adresse (valable `minutes` minutes). */
export function verificationCodeMail(
  to: string,
  branding: MailBranding,
  code: string,
  minutes: number,
): MailMessage {
  return renderMail(to, branding, {
    subject: `Votre code de vérification : ${code}`,
    paragraphs: [
      'Bonjour,',
      `Voici le code pour confirmer cette adresse e-mail dans Boutik. Il est valable ${minutes} minutes.`,
    ],
    highlight: { kind: 'code', value: code },
    footnote:
      "Si vous n'avez rien demandé, ignorez ce message : rien ne change.",
  });
}

/** Avertissement envoyé à l'ANCIENNE adresse quand l'e-mail de récupération change. */
export function emailChangedWarningMail(
  to: string,
  branding: MailBranding,
  newEmailMasked: string,
  when: string,
): MailMessage {
  return renderMail(to, branding, {
    subject: 'Votre e-mail de récupération a changé',
    paragraphs: [
      'Bonjour,',
      `Le ${when}, l'e-mail de récupération de votre compte Boutik a été remplacé par ${newEmailMasked}.`,
      'Cette adresse-ci ne permet plus de récupérer le mot de passe.',
    ],
    footnote:
      "Si ce n'est pas vous, changez votre mot de passe tout de suite et prévenez la boutique.",
  });
}

/** `mamadou@gmail.com` → `m*****@gmail.com` : assez pour reconnaître l'adresse, pas pour la copier. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return '***';
  return `${email[0]}${'*'.repeat(Math.min(at - 1, 6))}${email.slice(at)}`;
}

/** « 27/12/2026 à 10:15 », à l'heure de Conakry. */
export function formatMailDate(date: Date): string {
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Africa/Conakry',
    dateStyle: 'short',
    timeStyle: 'short',
  })
    .format(date)
    .replace(' ', ' à ');
}

/** Lien de réinitialisation du mot de passe (valable `minutes` minutes, une seule fois). */
export function resetLinkMail(
  to: string,
  branding: MailBranding,
  url: string,
  minutes: number,
): MailMessage {
  return renderMail(to, branding, {
    subject: 'Réinitialiser votre mot de passe',
    paragraphs: [
      'Bonjour,',
      `Vous avez demandé à réinitialiser votre mot de passe Boutik. Touchez le bouton pour en choisir un nouveau. Le lien est valable ${minutes} minutes et ne sert qu'une fois.`,
    ],
    highlight: { kind: 'link', label: 'Choisir un nouveau mot de passe', url },
    footnote:
      "Si vous n'avez rien demandé, ignorez ce message : votre mot de passe ne change pas.",
  });
}

/** Confirmation envoyée une fois le mot de passe changé. */
export function passwordChangedMail(
  to: string,
  branding: MailBranding,
  when: string,
): MailMessage {
  return renderMail(to, branding, {
    subject: 'Votre mot de passe a été changé',
    paragraphs: [
      'Bonjour,',
      `Votre mot de passe Boutik a été changé le ${when}. Tous vos appareils ont été déconnectés : reconnectez-vous avec le nouveau.`,
    ],
    footnote:
      "Si ce n'est pas vous, contactez la boutique tout de suite (coordonnées ci-dessous).",
  });
}

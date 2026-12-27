/** Un e-mail prêt à partir : l'adaptateur ne connaît ni le métier ni la mise en page. */
export interface MailMessage {
  to: string;
  subject: string;
  /** Version texte (clients sans HTML, lecture de l'aperçu). */
  text: string;
  html: string;
}

export const MAIL_SENDER = Symbol('MAIL_SENDER');

/**
 * Port d'envoi. `console` (développement, tests) écrit l'e-mail dans les journaux ;
 * `brevo` appelle l'API HTTP transactionnelle. Une erreur d'envoi lève une exception :
 * c'est à l'appelant de décider s'il la montre ou s'il la journalise.
 */
export interface IMailSender {
  send(message: MailMessage): Promise<void>;
}

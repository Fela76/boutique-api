import { BrevoMailSender } from './brevo-mail.sender';
import type { MailMessage } from './mail.port';

const MESSAGE: MailMessage = {
  to: 'patron@exemple.com',
  subject: 'Test',
  text: 'texte',
  html: '<p>texte</p>',
};
const OPTIONS = {
  apiKey: 'cle-secrete',
  fromEmail: 'b@exemple.com',
  fromName: 'Boutik',
};

function reponse(status: number): Response {
  return new Response('{}', { status });
}

describe('BrevoMailSender', () => {
  it('appelle l’API HTTP de Brevo avec la clé, l’expéditeur et le contenu', async () => {
    const fetcher = jest.fn().mockResolvedValue(reponse(201));
    await new BrevoMailSender(OPTIONS, fetcher).send(MESSAGE);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((init.headers as Record<string, string>)['api-key']).toBe(
      'cle-secrete',
    );
    expect(JSON.parse(init.body as string)).toMatchObject({
      sender: { email: 'b@exemple.com', name: 'Boutik' },
      to: [{ email: 'patron@exemple.com' }],
      textContent: 'texte',
      htmlContent: '<p>texte</p>',
    });
  });

  it('réessaie une fois après un échec, puis réussit', async () => {
    const fetcher = jest
      .fn()
      .mockResolvedValueOnce(reponse(503))
      .mockResolvedValueOnce(reponse(201));
    await new BrevoMailSender(OPTIONS, fetcher).send(MESSAGE);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('abandonne après la seconde tentative, sans citer l’adresse ni la clé', async () => {
    const fetcher = jest.fn().mockResolvedValue(reponse(500));
    const promesse = new BrevoMailSender(OPTIONS, fetcher).send(MESSAGE);
    await expect(promesse).rejects.toThrow('Brevo a répondu 500');
    await expect(promesse).rejects.not.toThrow(/cle-secrete|patron@/);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

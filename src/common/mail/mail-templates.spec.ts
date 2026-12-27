import {
  emailChangedWarningMail,
  maskEmail,
  verificationCodeMail,
} from './mail-templates';

const BRANDING = {
  nom: 'Boutique <Diallo>',
  logoUrl: 'https://cdn.exemple.com/logo.png',
  telephone: '+224 622 00 00 01',
};

describe('e-mails', () => {
  it('le code de vérification figure en texte et en HTML, avec sa durée', () => {
    const mail = verificationCodeMail('a@b.com', BRANDING, '048213', 10);
    expect(mail.to).toBe('a@b.com');
    expect(mail.subject).toContain('048213');
    expect(mail.text).toContain('048213');
    expect(mail.text).toContain('10 minutes');
    expect(mail.html).toContain('048213');
  });

  it('habille avec le nom et le logo de la boutique, nom protégé du HTML', () => {
    const mail = verificationCodeMail('a@b.com', BRANDING, '123456', 10);
    expect(mail.html).toContain('Boutique &lt;Diallo&gt;');
    expect(mail.html).not.toContain('<Diallo>');
    expect(mail.html).toContain('src="https://cdn.exemple.com/logo.png"');
    expect(mail.text).toContain('+224 622 00 00 01');
  });

  it('n’affiche pas un logo gardé dans la base (data:)', () => {
    const mail = verificationCodeMail(
      'a@b.com',
      { ...BRANDING, logoUrl: 'data:image/png;base64,AAAA' },
      '123456',
      10,
    );
    expect(mail.html).not.toContain('<img');
  });

  it('l’avertissement de changement masque la nouvelle adresse', () => {
    const mail = emailChangedWarningMail(
      'ancien@b.com',
      BRANDING,
      maskEmail('mamadou.diallo@gmail.com'),
      '27/12/2026 à 10:15',
    );
    expect(mail.to).toBe('ancien@b.com');
    expect(mail.text).toContain('m******@gmail.com');
    expect(mail.text).not.toContain('mamadou.diallo');
    expect(mail.text).toContain("Si ce n'est pas vous");
  });
});

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  Barcode,
  BusinessDate,
  CommercialName,
  Email,
  ExpiryDate,
  Gnf,
  Identifiant,
  LegalId,
  LoginPassword,
  LongText,
  NewPassword,
  Percent,
  PeriodEnd,
  PersonName,
  Phone,
  Quantity,
  Reference,
  SearchText,
  ShortText,
  Threshold,
  UnitName,
} from './decorators';

class Sample {
  @PersonName() nom!: string;
  @PersonName({ optional: true }) nomOptionnel?: string;
  @CommercialName() produit!: string;
  @CommercialName({ max: 60, optional: true }) categorie?: string;
  @CommercialName({ optional: true, empty: 'allow' }) slogan?: string;
  @UnitName() unite!: string;
  @ShortText() motif!: string;
  @LongText({ optional: true, empty: 'null' }) adresse?: string | null;
  @LongText({ optional: true, multiline: true }) notes?: string;
  @Reference({ optional: true }) reference?: string;
  @Phone({ optional: true, empty: 'null' }) telephone?: string | null;
  @Phone() telObligatoire!: string;
  @Identifiant() identifiant!: string;
  @NewPassword({ loginField: 'identifiant' }) motDePasse!: string;
  @LoginPassword() motDePasseConnexion!: string;
  @Gnf() prix!: number;
  @Gnf({ min: 0, optional: true }) frais?: number;
  @Gnf({ fromQuery: true, optional: true }) minTotal?: number;
  @Quantity() quantite!: number;
  @Threshold({ optional: true }) seuil?: number;
  @Percent({ optional: true }) pct?: number;
  @Barcode({ optional: true }) code?: string | null;
  @Email({ optional: true, empty: 'allow' }) email?: string;
  @LegalId({ optional: true, empty: 'allow' }) nif?: string;
  @BusinessDate() date!: string;
  @ExpiryDate({ optional: true }) peremption?: string;
  @SearchText() search?: string;
  @BusinessDate({ optional: true }) from?: string;
  @PeriodEnd('from') @BusinessDate({ optional: true }) to?: string;
}

const VALID = {
  nom: 'Mamadou Diallo',
  produit: 'Savon Lux 125 g',
  unite: 'g',
  motif: 'erreur de saisie',
  telObligatoire: '622 00 00 01',
  identifiant: 'Caisse.1',
  motDePasse: 'Boutik2026',
  motDePasseConnexion: 'abc',
  prix: 5000,
  quantite: 2,
  date: '2026-01-15',
};

async function errorsOf(input: Record<string, unknown>) {
  const instance = plainToInstance(Sample, { ...VALID, ...input });
  const errors = await validate(instance, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return {
    instance,
    codes: Object.fromEntries(
      errors.map((e) => [e.property, Object.values(e.constraints ?? {})[0]]),
    ) as Record<string, string | undefined>,
  };
}

describe('décorateurs de saisie', () => {
  it('une saisie correcte passe et est enregistrée nettoyée', async () => {
    const { codes, instance } = await errorsOf({
      nom: '  Mamadou   Diallo ',
      identifiant: ' Caisse.1 ',
      telephone: '+224 622 00 00 02',
      email: ' Boutique@Exemple.GN ',
      nif: ' 123-abc ',
    });
    expect(codes).toEqual({});
    expect(instance.nom).toBe('Mamadou Diallo');
    expect(instance.identifiant).toBe('caisse.1');
    expect(instance.telObligatoire).toBe('+224622000001');
    expect(instance.telephone).toBe('+224622000002');
    expect(instance.email).toBe('boutique@exemple.gn');
    expect(instance.nif).toBe('123-ABC');
  });

  describe('les 15 saisies piégées', () => {
    it('nom = "  " : refusé (obligatoire), plus enregistré vide', async () => {
      expect((await errorsOf({ nom: '  ' })).codes.nom).toBe('text.required');
      expect((await errorsOf({ produit: '  ' })).codes.produit).toBe(
        'text.required',
      );
    });
    it('nom avec <img onerror>', async () => {
      const { codes } = await errorsOf({
        nom: '<img src=x onerror=alert(1)>',
        produit: '<img src=x onerror=alert(1)>',
      });
      expect(codes.nom).toBe('name.invalid-char');
      expect(codes.produit).toBe('name.invalid-char');
    });
    it('nom avec U+200B seul ou U+0000 : nettoyé, puis jugé', async () => {
      expect((await errorsOf({ nom: '\u200B\u200B' })).codes.nom).toBe(
        'text.required',
      );
      const ok = await errorsOf({ nom: 'Al\u0000i\u200Bou Bah' });
      expect(ok.codes).toEqual({});
      expect(ok.instance.nom).toBe('Aliou Bah');
    });
    it('formule de tableur en tête', async () => {
      expect(
        (await errorsOf({ produit: '=HYPERLINK("http://x","y")' })).codes
          .produit,
      ).toBe('name.formula');
    });
    it('téléphone "abcdef" et "6"', async () => {
      expect((await errorsOf({ telephone: 'abcdef' })).codes.telephone).toBe(
        'phone.invalid',
      );
      expect((await errorsOf({ telephone: '6' })).codes.telephone).toBe(
        'phone.invalid',
      );
    });
    it('identifiant "a b c"', async () => {
      expect((await errorsOf({ identifiant: 'a b c' })).codes.identifiant).toBe(
        'identifiant.invalid',
      );
    });
    it('mot de passe "      "', async () => {
      expect((await errorsOf({ motDePasse: '      ' })).codes.motDePasse).toBe(
        'password.only-spaces',
      );
    });
    it('NIF "<b>???</b>"', async () => {
      expect((await errorsOf({ nif: '<b>???</b>' })).codes.nif).toBe(
        'legal-id.invalid',
      );
    });
  });

  it('un mot de passe égal à l’identifiant est refusé', async () => {
    const { codes } = await errorsOf({
      identifiant: 'boutik2026',
      motDePasse: 'Boutik2026',
    });
    expect(codes.motDePasse).toBe('password.same-as-login');
  });

  it('la connexion garde l’ancienne règle : 6 caractères et même sans chiffre', async () => {
    expect((await errorsOf({ motDePasseConnexion: 'abcdef' })).codes).toEqual(
      {},
    );
    expect(
      (await errorsOf({ motDePasseConnexion: '' })).codes.motDePasseConnexion,
    ).toBe('text.required');
    expect(
      (await errorsOf({ motDePasseConnexion: 'x'.repeat(129) })).codes
        .motDePasseConnexion,
    ).toBe('text.too-long');
  });

  it('champ optionnel : absent ou null passe ; vide devient null quand demandé', async () => {
    const { codes, instance } = await errorsOf({
      adresse: '   ',
      telephone: '',
      nomOptionnel: null,
    });
    expect(codes).toEqual({});
    expect(instance.adresse).toBeNull();
    expect(instance.telephone).toBeNull();
  });

  it('PATCH : un champ optionnel envoyé vide est refusé (pas de nom vide)', async () => {
    expect((await errorsOf({ nomOptionnel: '  ' })).codes.nomOptionnel).toBe(
      'text.required',
    );
  });

  it('slogan : vide permis, mais un texte à contrôler l’est quand même', async () => {
    expect((await errorsOf({ slogan: '' })).codes).toEqual({});
    expect((await errorsOf({ slogan: '=1+1' })).codes.slogan).toBe(
      'name.formula',
    );
  });

  it('surcharge de longueur du catalogue (catégorie : 60)', async () => {
    expect(
      (await errorsOf({ categorie: 'x'.repeat(61) })).codes.categorie,
    ).toBe('text.too-long');
    expect((await errorsOf({ categorie: 'Boissons' })).codes).toEqual({});
  });

  it('notes sur plusieurs lignes : retours gardés, balises refusées', async () => {
    const ok = await errorsOf({ notes: 'ligne 1\n\n\n\nligne 2' });
    expect(ok.instance.notes).toBe('ligne 1\n\nligne 2');
    expect(
      (await errorsOf({ notes: 'voir <a href=x>ici</a>' })).codes.notes,
    ).toBe('text.tags');
  });

  it('montants, quantités, pourcentages', async () => {
    expect((await errorsOf({ prix: 12.5 })).codes.prix).toBe('amount.invalid');
    expect((await errorsOf({ prix: '12000' })).codes.prix).toBe(
      'amount.invalid',
    );
    expect((await errorsOf({ prix: 0 })).codes.prix).toBe('amount.min');
    expect((await errorsOf({ prix: 2e12 })).codes.prix).toBe('amount.max');
    expect((await errorsOf({ frais: 0 })).codes).toEqual({});
    expect((await errorsOf({ quantite: 0.0005 })).codes.quantite).toBe(
      'quantity.decimals',
    );
    expect((await errorsOf({ seuil: 0 })).codes).toEqual({});
    expect((await errorsOf({ seuil: 2_000_000 })).codes.seuil).toBe(
      'quantity.max',
    );
    expect((await errorsOf({ pct: 101 })).codes.pct).toBe('percent.invalid');
  });

  it('un montant venu d’une URL (« 5000 ») est converti ; « abc » est refusé', async () => {
    const ok = await errorsOf({ minTotal: '5000' });
    expect(ok.codes).toEqual({});
    expect(ok.instance.minTotal).toBe(5000);
    expect((await errorsOf({ minTotal: 'abc' })).codes.minTotal).toBe(
      'amount.invalid',
    );
  });

  it('code-barres : vide devient null, clé de contrôle vérifiée', async () => {
    expect((await errorsOf({ code: '' })).instance.code).toBeNull();
    expect((await errorsOf({ code: '3017620422003' })).codes).toEqual({});
    expect((await errorsOf({ code: '3017620422004' })).codes.code).toBe(
      'barcode.checksum',
    );
    expect((await errorsOf({ code: 'ab' })).codes.code).toBe('barcode.invalid');
  });

  it('e-mail', async () => {
    expect((await errorsOf({ email: 'pas-un-mail' })).codes.email).toBe(
      'email.invalid',
    );
    expect((await errorsOf({ email: '' })).codes).toEqual({});
  });

  it('dates, péremption, période', async () => {
    expect((await errorsOf({ date: '2999-01-01' })).codes.date).toBe(
      'date.future',
    );
    expect((await errorsOf({ date: '2026-02-31' })).codes.date).toBe(
      'date.invalid',
    );
    expect(
      (await errorsOf({ peremption: '2100-01-01' })).codes.peremption,
    ).toBe('date.range');
    expect(
      (await errorsOf({ from: '2026-02-01', to: '2026-01-01' })).codes.to,
    ).toBe('date.range');
    expect(
      (await errorsOf({ from: '2026-01-01', to: '2026-02-01' })).codes,
    ).toEqual({});
  });

  it('recherche : nettoyée, 100 caractères au plus', async () => {
    const ok = await errorsOf({ search: '  savon   lux ' });
    expect(ok.instance.search).toBe('savon lux');
    expect((await errorsOf({ search: 'x'.repeat(101) })).codes.search).toBe(
      'text.too-long',
    );
  });

  it('référence de paiement', async () => {
    expect((await errorsOf({ reference: 'OM-12345/A' })).codes).toEqual({});
    expect((await errorsOf({ reference: '<x>' })).codes.reference).toBe(
      'name.invalid-char',
    );
  });

  it('un type inattendu (tableau, objet, nombre) est refusé, sans exception', async () => {
    const { codes } = await errorsOf({
      nom: ['a'],
      produit: { $ne: null },
      motif: 12,
      telObligatoire: 622000001,
      identifiant: {},
    });
    expect(codes.nom).toBe('text.type');
    expect(codes.produit).toBe('text.type');
    expect(codes.motif).toBe('text.type');
    expect(codes.telObligatoire).toBe('phone.invalid');
    expect(codes.identifiant).toBe('text.type');
  });

  it('un message de refus ne contient jamais la valeur saisie', async () => {
    const secret = 'SECRET<script>';
    const { codes } = await errorsOf({ produit: secret, motif: secret });
    for (const message of Object.values(codes)) {
      expect(message).toMatch(/^[a-z-]+\.[a-z-]+$/);
    }
  });
});

import { checkBarcode, hasValidGs1Checksum } from './barcode';
import { safeCell } from './export-safe';
import { checkBusinessDate, checkExpiryDate, isOrderedPeriod } from './dates';
import { checkIdentifiant, normalizeIdentifiant } from './identifiant';
import { checkAmount, checkPercent, checkQuantity } from './numbers';
import { checkNewPassword } from './password';
import { normalizePhone, parsePhone } from './phone';
import { MAX_AMOUNT } from './rules';
import { cleanText } from './sanitize';
import { checkText, TEXT_RULES } from './text-rules';
import { internalEan13 } from '../../modules/products/ean13';

describe('cleanText (nettoyage commun)', () => {
  it('retire espaces de bord, réduit les espaces multiples', () => {
    expect(cleanText('  Mamadou    Diallo  ')).toBe('Mamadou Diallo');
  });

  it('retire contrôles et invisibles (U+0000, U+200B, BOM, marques de direction)', () => {
    expect(cleanText('Ali\u0000\u200Bou\uFEFF')).toBe('Aliou');
    expect(cleanText('a\u202Eb\u2060c\u0085d')).toBe('abcd');
  });

  it('une tabulation sépare deux mots au lieu de les coller', () => {
    expect(cleanText('Savon\tLux')).toBe('Savon Lux');
  });

  it('normalise en NFC : « é » décomposé = « é » composé', () => {
    expect(cleanText('Cafe\u0301')).toBe('Café');
  });

  it('une ligne : les retours deviennent des espaces', () => {
    expect(cleanText('a\nb\r\nc')).toBe('a b c');
  });

  it('plusieurs lignes : on garde les retours, au plus une ligne vide de suite', () => {
    expect(cleanText('a  \n\n\n\n b \r\n c', true)).toBe('a\n\nb\nc');
  });

  it('une valeur qui n’est pas un texte est rendue telle quelle', () => {
    expect(cleanText(42)).toBe(42);
    expect(cleanText(null)).toBeNull();
  });

  it('« tout en espaces » devient vide', () => {
    expect(cleanText('   \u200B  ')).toBe('');
  });
});

describe('texte : règles par type', () => {
  const person = (v: unknown) => checkText(cleanText(v), TEXT_RULES.personName);
  const commercial = (v: unknown) =>
    checkText(cleanText(v), TEXT_RULES.commercialName);
  const short = (v: unknown) => checkText(cleanText(v), TEXT_RULES.shortText);

  it.each([
    'Mamadou Diallo',
    'Aïssatou Bah',
    'N’Faly Kouyaté',
    "Mariama N'Diaye",
    'Jean-Pierre',
    'Fatoumata Binta Camara',
    'محمد علي',
    'Сидибе',
  ])('nom de personne valide : %s', (name) => {
    expect(person(name)).toBeNull();
  });

  it.each([
    ['  ', 'text.required'],
    ['A', 'text.too-short'],
    ['<img src=x onerror=alert(1)>', 'name.invalid-char'],
    ['=HYPERLINK("http://x")', 'name.invalid-char'],
    ['Ali123', 'name.invalid-char'],
    ['. .', 'name.no-letter'],
    ['A.', 'name.no-letter'],
    ['-Ali', 'name.invalid-char'],
    ['\u200B\u200B', 'text.required'],
    [12, 'text.type'],
    ['x'.repeat(81), 'text.too-long'],
  ])('nom de personne refusé : %j → %s', (name, code) => {
    expect(person(name)).toBe(code);
  });

  it.each([
    'Savon Lux 125 g',
    'Lait en poudre 400g (Nido)',
    'Huile 1,5 L',
    'Riz 50 kg - parfumé',
    'Jus 25 cl x 24',
    'Café N°5',
    'Pack : 6 bouteilles',
    'Soupe & Co / 100%',
  ])('nom commercial valide : %s', (name) => {
    expect(commercial(name)).toBeNull();
  });

  it.each([
    ['=SOMME(A1)', 'name.formula'],
    ['+224622000001', 'name.formula'],
    ['-cmd', 'name.formula'],
    ['@admin', 'name.formula'],
    ['1234', 'name.no-letter'],
    ['<b>Savon</b>', 'name.invalid-char'],
    ['Savon;DROP', 'name.invalid-char'],
    ['  ', 'text.required'],
    ['x'.repeat(121), 'text.too-long'],
  ])('nom commercial refusé : %j → %s', (name, code) => {
    expect(commercial(name)).toBe(code);
  });

  it('une unité d’un seul caractère est valide (g, l, m)', () => {
    for (const unit of ['g', 'l', 'm', 'kg']) {
      expect(checkText(unit, TEXT_RULES.unitName)).toBeNull();
    }
    expect(checkText('1', TEXT_RULES.unitName)).toBe('name.no-letter');
  });

  it('texte court : 3 à 200, une ligne, sans balise', () => {
    expect(short('erreur de saisie')).toBeNull();
    expect(short('ab')).toBe('text.too-short');
    expect(short('x'.repeat(201))).toBe('text.too-long');
    expect(short('<script>alert(1)</script>')).toBe('text.tags');
    expect(short('stock < 5 et > 2')).toBeNull();
  });

  it('texte long : vide permis, 500 au plus', () => {
    expect(checkText('', TEXT_RULES.longText)).toBeNull();
    expect(checkText('x'.repeat(501), TEXT_RULES.longText)).toBe(
      'text.too-long',
    );
    expect(checkText('<b>gras</b>', TEXT_RULES.longText)).toBe('text.tags');
  });
});

describe('téléphone', () => {
  it.each([
    ['622000001', '+224622000001'],
    ['622 00 00 01', '+224622000001'],
    ['+224 622 00 00 01', '+224622000001'],
    ['00224622000001', '+224622000001'],
    ['224622000001', '+224622000001'],
    ['+224-622-000-001', '+224622000001'],
    ['664.12.34.56', '+224664123456'],
    ['301000000', '+224301000000'],
    ['+221 77 123 45 67', '+221771234567'],
    ['+33 6 12 34 56 78', '+33612345678'],
  ])('valide : %s → %s', (raw, saved) => {
    expect(parsePhone(raw)?.e164).toBe(saved);
    expect(normalizePhone(raw)).toBe(saved);
  });

  it.each([
    'abcdef',
    '6',
    '12345',
    '722000001',
    '62200000',
    '6220000011',
    '+224 722 00 00 01',
    '+224622',
    '+1234567',
    '+1234567890123456',
    '+0622000001',
    '622-000-001a',
    '++224622000001',
    '',
  ])('refusé : %j', (raw) => {
    expect(parsePhone(raw)).toBeNull();
    expect(normalizePhone(raw)).toBe(raw);
  });

  it('un numéro guinéen donne ses 9 chiffres', () => {
    expect(parsePhone('+224 622 00 00 01')?.national).toBe('622000001');
    expect(parsePhone('+221771234567')?.national).toBeNull();
  });
});

describe('identifiant', () => {
  it.each([
    ['Mamadou.Diallo', 'mamadou.diallo'],
    ['  caisse_1 ', 'caisse_1'],
    ['622 00 00 01', '622000001'],
    ['+224622000001', '622000001'],
    ['+221 77 123 45 67', '+221771234567'],
  ])('valide : %j → %s', (raw, saved) => {
    const normalized = normalizeIdentifiant(raw);
    expect(normalized).toBe(saved);
    expect(checkIdentifiant(normalized)).toBeNull();
  });

  it.each([
    'a b c',
    'ab',
    'x'.repeat(33),
    'adm!n',
    'jean@mail',
    '6',
    'é.dupont',
  ])('refusé : %j', (raw) => {
    expect(checkIdentifiant(normalizeIdentifiant(raw))).toBe(
      'identifiant.invalid',
    );
  });
});

describe('mot de passe (nouveau)', () => {
  it('accepte 8 à 128 caractères avec une lettre et un chiffre', () => {
    expect(checkNewPassword('Boutik2026')).toBeNull();
    expect(checkNewPassword('a1'.repeat(64))).toBeNull();
    expect(checkNewPassword('motdepasse 1')).toBeNull();
  });

  it.each([
    ['      ', 'password.only-spaces'],
    ['        ', 'password.only-spaces'],
    ['abc123', 'password.too-short'],
    ['abcdefgh', 'password.weak'],
    ['12345678', 'password.weak'],
    ['a1'.repeat(65), 'password.too-long'],
  ])('refuse %j → %s', (value, code) => {
    expect(checkNewPassword(value)).toBe(code);
  });

  it('refuse un mot de passe égal à l’identifiant', () => {
    expect(checkNewPassword('Mamadou1', 'mamadou1')).toBe(
      'password.same-as-login',
    );
    expect(checkNewPassword('Mamadou1', 'autre')).toBeNull();
  });

  it('ne nettoie jamais : les espaces du milieu comptent', () => {
    expect(checkNewPassword(' a1b2c3d ')).toBeNull();
  });
});

describe('montant, quantité, pourcentage', () => {
  it('montant : entier sûr, au plus MAX_AMOUNT', () => {
    expect(checkAmount(5000)).toBeNull();
    expect(checkAmount(MAX_AMOUNT)).toBeNull();
    expect(checkAmount(MAX_AMOUNT + 1)).toBe('amount.max');
    expect(checkAmount(0)).toBe('amount.min');
    expect(checkAmount(0, 0)).toBeNull();
    expect(checkAmount(-1, 0)).toBe('amount.min');
    expect(checkAmount(12.5)).toBe('amount.invalid');
    expect(checkAmount('12000')).toBe('amount.invalid');
    expect(checkAmount(Number.NaN)).toBe('amount.invalid');
    expect(checkAmount(Infinity)).toBe('amount.invalid');
    expect(checkAmount(null)).toBe('amount.invalid');
  });

  it('quantité : 3 décimales, > 0, au plus 1 000 000', () => {
    expect(checkQuantity(1)).toBeNull();
    expect(checkQuantity(0.001)).toBeNull();
    expect(checkQuantity(2.5)).toBeNull();
    expect(checkQuantity(1_000_000)).toBeNull();
    expect(checkQuantity(1_000_001)).toBe('quantity.max');
    expect(checkQuantity(0)).toBe('quantity.min');
    expect(checkQuantity(-2)).toBe('quantity.min');
    expect(checkQuantity(0.0001)).toBe('quantity.decimals');
    expect(checkQuantity(1e-7)).toBe('quantity.decimals');
    expect(checkQuantity('3')).toBe('quantity.invalid');
    expect(checkQuantity(Number.NaN)).toBe('quantity.invalid');
  });

  it('comptage : 0 permis', () => {
    expect(checkQuantity(0, 'zero')).toBeNull();
    expect(checkQuantity(-0.5, 'zero')).toBe('quantity.min');
  });

  it('pourcentage : 0 à 100, 2 décimales', () => {
    expect(checkPercent(0)).toBeNull();
    expect(checkPercent(100)).toBeNull();
    expect(checkPercent(12.55)).toBeNull();
    expect(checkPercent(100.01)).toBe('percent.invalid');
    expect(checkPercent(-1)).toBe('percent.invalid');
    expect(checkPercent(12.555)).toBe('percent.invalid');
    expect(checkPercent('10')).toBe('percent.invalid');
  });
});

describe('code-barres', () => {
  it('vérifie la clé de contrôle EAN/UPC/ITF', () => {
    expect(checkBarcode('3017620422003')).toBe('ok'); // EAN-13
    expect(checkBarcode('96385074')).toBe('ok'); // EAN-8
    expect(checkBarcode('036000291452')).toBe('ok'); // UPC-A
    expect(checkBarcode('10012345678902')).toBe('ok'); // ITF-14
    expect(checkBarcode('3017620422004')).toBe('checksum');
    expect(checkBarcode('96385075')).toBe('checksum');
    expect(hasValidGs1Checksum('3017620422003')).toBe(true);
  });

  it('accepte un code court ou alphanumérique sans clé', () => {
    expect(checkBarcode('ABC-1234')).toBe('ok');
    expect(checkBarcode('12345')).toBe('ok');
    expect(checkBarcode('1234')).toBe('ok');
  });

  it.each([
    '123',
    'ab',
    'x'.repeat(33),
    'AB 12',
    'AB_12',
    'é1234',
    '12/345',
    7,
  ])('refuse %j', (value) => {
    expect(checkBarcode(value)).toBe('invalid');
  });

  it('les codes internes générés par l’app (EAN-13, préfixe 20-29) restent valides', () => {
    for (const sequence of [1, 2, 99, 1234, 99999]) {
      for (const device of [0, 1, 7]) {
        expect(checkBarcode(internalEan13(sequence, device))).toBe('ok');
      }
    }
  });
});

describe('dates', () => {
  const now = new Date('2026-12-25T12:00:00Z');

  it('date d’opération : réelle, ≥ 2020-01-01, pas dans le futur', () => {
    expect(checkBusinessDate('2026-12-25', now)).toBeNull();
    expect(checkBusinessDate('2020-01-01', now)).toBeNull();
    expect(checkBusinessDate('2026-12-26', now)).toBeNull(); // 1 jour de tolérance
    expect(checkBusinessDate('2026-12-27', now)).toBe('date.future');
    expect(checkBusinessDate('2019-12-31', now)).toBe('date.too-old');
    expect(checkBusinessDate('2026-02-30', now)).toBe('date.invalid');
    expect(checkBusinessDate('2026-13-01', now)).toBe('date.invalid');
    expect(checkBusinessDate('25/12/2026', now)).toBe('date.invalid');
    expect(checkBusinessDate(20261225, now)).toBe('date.invalid');
  });

  it('année bissextile', () => {
    expect(checkBusinessDate('2024-02-29', now)).toBeNull();
    expect(checkBusinessDate('2025-02-29', now)).toBe('date.invalid');
  });

  it('date-heure : seulement quand elle est permise, 24 h de tolérance', () => {
    expect(checkBusinessDate('2026-12-25T10:00:00Z', now)).toBe('date.invalid');
    const opts = { allowTime: true };
    expect(checkBusinessDate('2026-12-25T10:00:00Z', now, opts)).toBeNull();
    expect(checkBusinessDate('2026-12-26T11:00:00Z', now, opts)).toBeNull();
    expect(checkBusinessDate('2026-12-26T13:00:00Z', now, opts)).toBe(
      'date.future',
    );
    expect(checkBusinessDate('2026-12-25T10:00', now, opts)).toBe(
      'date.invalid',
    );
  });

  it('péremption : dans 10 ans au plus, peut être passée mais pas avant 2020', () => {
    expect(checkExpiryDate('2027-06-30', now)).toBeNull();
    expect(checkExpiryDate('2036-12-25', now)).toBeNull();
    expect(checkExpiryDate('2036-12-26', now)).toBe('date.range');
    expect(checkExpiryDate('2026-12-01', now)).toBeNull();
    expect(checkExpiryDate('2019-06-01', now)).toBe('date.too-old');
    expect(checkExpiryDate('nope', now)).toBe('date.invalid');
  });

  it('période : « du » ne vient pas après « au »', () => {
    expect(isOrderedPeriod('2026-01-01', '2026-01-02')).toBe(true);
    expect(isOrderedPeriod('2026-01-02', '2026-01-02')).toBe(true);
    expect(isOrderedPeriod('2026-01-03', '2026-01-02')).toBe(false);
    expect(isOrderedPeriod(undefined, '2026-01-02')).toBe(true);
  });
});

describe('export : cellules neutralisées', () => {
  it.each([
    '=HYPERLINK("http://x","y")',
    '+33612345678',
    '-2+3',
    '@SUM(A1)',
    '\t=1+1',
  ])('préfixe une apostrophe : %j', (text) => {
    expect(safeCell(text)).toBe(`'${text}`);
  });

  it('laisse un texte normal tel quel', () => {
    expect(safeCell('Mamadou Diallo')).toBe('Mamadou Diallo');
    expect(safeCell('')).toBe('');
    expect(safeCell('Riz 50 kg - parfumé')).toBe('Riz 50 kg - parfumé');
  });
});

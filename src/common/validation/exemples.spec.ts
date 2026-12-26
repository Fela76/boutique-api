import { readFileSync } from 'fs';
import { join } from 'path';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  Barcode,
  BusinessDate,
  CommercialName,
  Email,
  ExpiryDate,
  FilterDate,
  Gnf,
  Identifiant,
  LegalId,
  LongText,
  NewPassword,
  Percent,
  PeriodEnd,
  PersonName,
  Phone,
  Quantity,
  ShortText,
} from './decorators';

/**
 * Rejoue `docs/reference/regles-saisie.exemples.json`, le fichier d'exemples COMMUN à l'API et au
 * web (copie identique dans boutique-web). Le même verdict des deux côtés = les règles sont les mêmes.
 */
interface Example {
  rule: string;
  input?: unknown;
  from?: string;
  to?: string;
  min?: number | string;
  identifiant?: string;
  valid: boolean;
  code?: string;
  normalized?: unknown;
}
interface ExamplesFile {
  now: string;
  cases: Example[];
}

const file = JSON.parse(
  readFileSync(
    join(__dirname, '../../../docs/reference/regles-saisie.exemples.json'),
    'utf8',
  ),
) as ExamplesFile;

class PhoneDto {
  @Phone() value!: string;
}
class IdentifiantDto {
  @Identifiant() value!: string;
}
class PasswordDto {
  identifiant!: string;
  @NewPassword({ loginField: 'identifiant' }) value!: string;
}
class Amount1Dto {
  @Gnf() value!: number;
}
class Amount0Dto {
  @Gnf({ min: 0 }) value!: number;
}
class QuantityDto {
  @Quantity() value!: number;
}
class QuantityZeroDto {
  @Quantity({ min: 'zero' }) value!: number;
}
class PercentDto {
  @Percent() value!: number;
}
class BarcodeDto {
  @Barcode() value!: string;
}
class PersonDto {
  @PersonName() value!: string;
}
class CommercialDto {
  @CommercialName() value!: string;
}
class ShortDto {
  @ShortText() value!: string;
}
class LongDto {
  @LongText({ empty: 'allow', multiline: true }) value!: string;
}
class EmailDto {
  @Email() value!: string;
}
class LegalDto {
  @LegalId() value!: string;
}
class BusinessDateDto {
  @BusinessDate() value!: string;
}
class FilterDateDto {
  @FilterDate() value!: string;
}
class ExpiryDateDto {
  @ExpiryDate() value!: string;
}
class PeriodDto {
  from!: string;
  @PeriodEnd('from') to!: string;
}

type Ctor = new () => { value?: unknown };

function dtoFor(example: Example): Ctor | null {
  const zero = example.min === 0;
  const table: Record<string, Ctor> = {
    phone: PhoneDto,
    identifiant: IdentifiantDto,
    password: PasswordDto,
    amount: zero ? Amount0Dto : Amount1Dto,
    quantity: example.min === 'zero' ? QuantityZeroDto : QuantityDto,
    percent: PercentDto,
    barcode: BarcodeDto,
    personName: PersonDto,
    commercialName: CommercialDto,
    shortText: ShortDto,
    longText: LongDto,
    email: EmailDto,
    legalId: LegalDto,
    businessDate: BusinessDateDto,
    filterDate: FilterDateDto,
    expiryDate: ExpiryDateDto,
  };
  return table[example.rule] ?? null;
}

describe('exemples communs des règles de saisie', () => {
  beforeAll(() => {
    jest.useFakeTimers({ now: new Date(file.now) });
  });
  afterAll(() => {
    jest.useRealTimers();
  });

  it('le fichier est lu', () => {
    expect(file.cases.length).toBeGreaterThan(150);
  });

  it.each(file.cases.map((c, i) => [i, c] as const))(
    'cas %i',
    async (_index, example) => {
      if (example.rule === 'period') {
        const dto = plainToInstance(PeriodDto, {
          from: example.from,
          to: example.to,
        });
        const issues = (await validate(dto)).flatMap((e) =>
          Object.values(e.constraints ?? {}),
        );
        expect(issues.length === 0).toBe(example.valid);
        return;
      }
      const Dto = dtoFor(example);
      if (Dto === null) throw new Error(`règle inconnue : ${example.rule}`);
      const plain: Record<string, unknown> = { value: example.input };
      if (example.rule === 'password') {
        plain.identifiant = example.identifiant;
      }
      const dto = plainToInstance(Dto, plain);
      const errors = await validate(dto, { forbidUnknownValues: false });
      const codes = errors.flatMap((e) => Object.values(e.constraints ?? {}));
      const value: unknown = dto.value;
      const label = JSON.stringify(example.input);
      if (example.valid) {
        expect({ label, codes }).toEqual({ label, codes: [] });
        if (example.normalized !== undefined) {
          expect({ label, value }).toEqual({
            label,
            value: example.normalized,
          });
        }
      } else {
        expect({ label, codes }).toEqual({ label, codes: [example.code] });
      }
    },
  );
});

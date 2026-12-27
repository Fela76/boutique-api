import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_PRODUCT_CATEGORIES,
  DEFAULT_UNITS,
  SHOP_PROFILES,
  SHOP_PROFILE_DATA,
  parseShopProfile,
} from '../../../prisma/default-data';
import { CreateCategoryDto } from '../categories/dto/category.dto';
import { CreateExpenseCategoryDto } from '../expenses/dto/expense.dto';
import { CreateUnitDto } from '../units/dto/unit.dto';

/** Les listes du profil GENERAL d'avant les profils : elles ne doivent jamais bouger (ADR 0013). */
const GENERAL_UNIT_NAMES = [
  'pièce',
  'kg',
  'g',
  'litre',
  'ml',
  'mètre',
  'sac',
  'carton',
  'paquet',
  'boîte',
  'bouteille',
  'sachet',
  'bidon',
  'douzaine',
  'lot',
];

async function problems(cls: new () => object, nom: string): Promise<string[]> {
  const errors = await validate(plainToInstance(cls, { nom }));
  return errors.map((error) => `${nom} : ${error.property}`);
}

describe('profils de boutique', () => {
  describe('GENERAL (inchangé)', () => {
    const general = SHOP_PROFILE_DATA.GENERAL;

    it('garde les 15 unités, les 6 catégories et les 8 dépenses d’avant', () => {
      expect(general.units.map((unit) => unit.nom)).toEqual(GENERAL_UNIT_NAMES);
      expect(general.productCategories).toEqual([
        'Alimentation',
        'Boissons',
        'Hygiène et beauté',
        'Entretien',
        'Quincaillerie',
        'Divers',
      ]);
      expect(general.expenseCategories).toEqual([
        'Loyer',
        'Électricité',
        'Transport',
        'Salaires',
        'Entretien',
        'Communication',
        'Réparations',
        'Autres dépenses',
      ]);
    });

    it('n’impose aucun ordre ni seuil', () => {
      expect(general.orderedUnits).toBe(false);
      expect(general.defaultThreshold).toBe(0);
    });

    it('les anciens exports restent ceux du profil GENERAL', () => {
      expect(DEFAULT_UNITS).toBe(general.units);
      expect(DEFAULT_PRODUCT_CATEGORIES).toBe(general.productCategories);
      expect(DEFAULT_EXPENSE_CATEGORIES).toBe(general.expenseCategories);
    });
  });

  describe('ELECTRONIQUE', () => {
    const electronique = SHOP_PROFILE_DATA.ELECTRONIQUE;

    it('a les 11 unités dans l’ordre voulu, seul le mètre est décimal', () => {
      expect(
        electronique.units.map((unit) => [unit.code, unit.nom, unit.decimale]),
      ).toEqual([
        ['PIECE', 'pièce', false],
        ['PAIRE', 'paire', false],
        ['LOT', 'lot', false],
        ['BOITE', 'boîte', false],
        ['PAQUET', 'paquet', false],
        ['CARTON', 'carton', false],
        ['METRE', 'mètre', true],
        ['ROULEAU', 'rouleau', false],
        ['KIT', 'kit', false],
        ['SET', 'set', false],
        ['DOUZAINE', 'douzaine', false],
      ]);
      expect(electronique.orderedUnits).toBe(true);
    });

    it('a les 15 catégories de produits', () => {
      expect(electronique.productCategories).toEqual([
        'Téléphones',
        'Accessoires téléphone',
        'Audio',
        'Informatique',
        'TV et vidéo',
        'Électroménager cuisine',
        'Électroménager maison',
        'Éclairage',
        'Énergie et solaire',
        'Électricité et câblage',
        'Beauté et soins',
        'Montres et gadgets',
        'Jeux et consoles',
        'Pièces de rechange',
        'Divers',
      ]);
    });

    it('a les 10 catégories de dépenses', () => {
      expect(electronique.expenseCategories).toEqual([
        'Loyer',
        'Électricité',
        'Groupe électrogène et carburant',
        'Transport',
        'Douane et dédouanement',
        'Salaires',
        'Internet et crédit',
        'Réparations',
        'Emballages',
        'Autres dépenses',
      ]);
    });

    it('propose un seuil d’alerte de 2', () => {
      expect(electronique.defaultThreshold).toBe(2);
    });
  });

  describe.each(SHOP_PROFILES)(
    '%s : cohérence et règles de saisie',
    (profil) => {
      const data = SHOP_PROFILE_DATA[profil];
      const key = (nom: string): string =>
        nom
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase();

      it('aucun doublon (sans tenir compte de la casse ni des accents)', () => {
        for (const list of [
          data.units.map((unit) => unit.nom),
          data.units.map((unit) => unit.code),
          data.productCategories,
          data.expenseCategories,
        ]) {
          const keys = list.map(key);
          expect(new Set(keys).size).toBe(keys.length);
        }
      });

      it('les noms d’unités respectent la règle de saisie', async () => {
        const all = await Promise.all(
          data.units.map((unit) => problems(CreateUnitDto, unit.nom)),
        );
        expect(all.flat()).toEqual([]);
      });

      it('les catégories de produits respectent la règle de saisie', async () => {
        const all = await Promise.all(
          data.productCategories.map((nom) => problems(CreateCategoryDto, nom)),
        );
        expect(all.flat()).toEqual([]);
      });

      it('les catégories de dépenses respectent la règle de saisie', async () => {
        const all = await Promise.all(
          data.expenseCategories.map((nom) =>
            problems(CreateExpenseCategoryDto, nom),
          ),
        );
        expect(all.flat()).toEqual([]);
      });

      it('le seuil par défaut est un nombre entier positif ou nul', () => {
        expect(Number.isInteger(data.defaultThreshold)).toBe(true);
        expect(data.defaultThreshold).toBeGreaterThanOrEqual(0);
      });
    },
  );

  describe('parseShopProfile', () => {
    it('sans valeur ou vide : GENERAL', () => {
      expect(parseShopProfile(undefined)).toBe('GENERAL');
      expect(parseShopProfile('')).toBe('GENERAL');
      expect(parseShopProfile('   ')).toBe('GENERAL');
    });

    it('accepte les deux profils, sans tenir compte de la casse', () => {
      expect(parseShopProfile('ELECTRONIQUE')).toBe('ELECTRONIQUE');
      expect(parseShopProfile(' electronique ')).toBe('ELECTRONIQUE');
      expect(parseShopProfile('General')).toBe('GENERAL');
    });

    it('refuse une valeur inconnue plutôt que de créer la mauvaise boutique', () => {
      expect(() => parseShopProfile('ELECTRO')).toThrow(/SEED_PROFIL/);
    });
  });
});

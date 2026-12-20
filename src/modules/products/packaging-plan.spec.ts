import { BadRequestException } from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import {
  assertNoDuplicates,
  buildPlan,
  normalizeInput,
} from './packaging-plan';
import type { PackagingRow } from './repositories/packagings-repository.interface';

function row(
  partial: Partial<PackagingRow> & { id: string; nom: string },
): PackagingRow {
  return {
    quantiteBase: 24,
    prixVente: null,
    prixMin: null,
    prixGros: null,
    prixMinGros: null,
    codeBarres: null,
    actif: true,
    ...partial,
  };
}

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    return error instanceof AppException ? error.code : 'AUTRE_ERREUR';
  }
  return undefined;
}

describe('normalizeInput', () => {
  it('nettoie le nom et le code, convertit le prix en bigint', () => {
    expect(
      normalizeInput({
        nom: '  Carton ',
        quantiteBase: 24,
        prixVente: 55000,
        codeBarres: ' 600 ',
      }),
    ).toEqual({
      nom: 'Carton',
      quantiteBase: 24,
      prixVente: 55000n,
      prixMin: null,
      prixGros: null,
      prixMinGros: null,
      codeBarres: '600',
    });
  });

  it('un prix ou un code absent, vide ou null devient null', () => {
    expect(
      normalizeInput({
        nom: 'Pack',
        quantiteBase: 6,
        codeBarres: '  ',
        prixVente: null,
        prixMin: null,
        prixGros: null,
        prixMinGros: null,
      }),
    ).toEqual({
      nom: 'Pack',
      quantiteBase: 6,
      prixVente: null,
      prixMin: null,
      prixGros: null,
      prixMinGros: null,
      codeBarres: null,
    });
  });

  it('RG-21 : refuse 1, 0, un négatif et un décimal', () => {
    for (const quantiteBase of [1, 0, -3, 2.5]) {
      expect(
        codeOf(() => normalizeInput({ nom: 'Carton', quantiteBase })),
      ).toBe(ErrorCode.PACKAGING_INVALID_QUANTITY);
    }
  });

  it('refuse un nom vide', () => {
    expect(() => normalizeInput({ nom: '   ', quantiteBase: 6 })).toThrow(
      BadRequestException,
    );
  });
});

describe('assertNoDuplicates', () => {
  const input = (nom: string, codeBarres: string | null = null) => ({
    nom,
    quantiteBase: 6,
    prixVente: null,
    prixMin: null,
    prixGros: null,
    prixMinGros: null,
    codeBarres,
  });

  it('refuse deux noms identiques, casse et accents ignorés', () => {
    expect(
      codeOf(() => assertNoDuplicates([input('Boîte'), input('BOITE')], 'p1')),
    ).toBe(ErrorCode.NAME_ALREADY_USED);
  });

  it('refuse deux fois le même code-barres', () => {
    expect(
      codeOf(() =>
        assertNoDuplicates([input('A', '111'), input('B', '111')], 'p1'),
      ),
    ).toBe(ErrorCode.BARCODE_ALREADY_USED);
  });

  it('accepte des noms et des codes différents, ou pas de code', () => {
    expect(() =>
      assertNoDuplicates(
        [input('A', '111'), input('B', '222'), input('C')],
        'p1',
      ),
    ).not.toThrow();
  });
});

describe('buildPlan', () => {
  const write = (nom: string, quantiteBase = 24) => ({
    nom,
    quantiteBase,
    prixVente: null,
    prixMin: null,
    prixGros: null,
    prixMinGros: null,
    codeBarres: null,
  });

  it('crée ce qui est nouveau', () => {
    const plan = buildPlan([], [write('Carton')]);

    expect(plan).toEqual({
      create: [write('Carton')],
      update: [],
      deactivate: [],
    });
  });

  it('retrouve un conditionnement par son nom, même casse ou accents différents', () => {
    const plan = buildPlan(
      [row({ id: 'k1', nom: 'Carton' })],
      [write('CARTON', 12)],
    );

    expect(plan.create).toEqual([]);
    expect(plan.update).toEqual([{ id: 'k1', data: write('CARTON', 12) }]);
    expect(plan.deactivate).toEqual([]);
  });

  it('renomme par identifiant', () => {
    const plan = buildPlan(
      [row({ id: 'k1', nom: 'Carton' })],
      [{ id: 'k1', ...write('Grand carton') }],
    );

    expect(plan.update).toEqual([{ id: 'k1', data: write('Grand carton') }]);
    expect(plan.create).toEqual([]);
  });

  it('désactive ce qui disparaît, sans toucher à ce qui est déjà désactivé', () => {
    const plan = buildPlan(
      [
        row({ id: 'k1', nom: 'Carton' }),
        row({ id: 'k2', nom: 'Pack', quantiteBase: 6 }),
        row({ id: 'k3', nom: 'Ancien', actif: false }),
      ],
      [write('Carton')],
    );

    expect(plan.deactivate).toEqual(['k2']);
  });

  it('réactive un conditionnement désactivé qui revient dans la liste', () => {
    const plan = buildPlan(
      [row({ id: 'k3', nom: 'Ancien', actif: false })],
      [write('Ancien')],
    );

    expect(plan.update).toEqual([{ id: 'k3', data: write('Ancien') }]);
    expect(plan.create).toEqual([]);
  });

  it('refuse un identifiant inconnu', () => {
    expect(() => buildPlan([], [{ id: 'nope', ...write('Carton') }])).toThrow(
      BadRequestException,
    );
  });

  it('refuse de renommer vers le nom d’un autre conditionnement, même désactivé', () => {
    const existing = [
      row({ id: 'k1', nom: 'Carton' }),
      row({ id: 'k2', nom: 'Pack', actif: false }),
    ];

    expect(
      codeOf(() => buildPlan(existing, [{ id: 'k1', ...write('pack') }])),
    ).toBe(ErrorCode.NAME_ALREADY_USED);
  });

  it('refuse le même identifiant deux fois', () => {
    const existing = [row({ id: 'k1', nom: 'Carton' })];

    expect(() =>
      buildPlan(existing, [
        { id: 'k1', ...write('Carton') },
        { id: 'k1', ...write('Carton bis') },
      ]),
    ).toThrow(BadRequestException);
  });
});

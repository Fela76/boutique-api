'use strict';

const { RuleTester } = require('eslint');
const { test } = require('node:test');
const rule = require('./require-boutique-id-filter');

const options = [{ models: { product: ['boutiqueId'], saleItem: ['sale'] } }];

test('require-boutique-id-filter', () => {
  new RuleTester().run('require-boutique-id-filter', rule, {
    valid: [
      { code: 'this.prisma.product.findMany({ where: { boutiqueId } })', options },
      {
        code: 'this.prisma.product.findFirst({ where: { id, boutiqueId, actif: true } })',
        options,
      },
      { code: 'tx.product.updateMany({ where: { AND: [{ boutiqueId }] }, data })', options },
      { code: 'this.prisma.saleItem.findMany({ where: { sale: { boutiqueId } } })', options },
      // Modèle non configuré : table technique, ignorée.
      { code: 'this.prisma.userSession.findUnique({ where: { id } })', options },
      // `create` n'a pas de `where`.
      { code: 'this.prisma.product.create({ data })', options },
    ],
    invalid: [
      {
        code: 'this.prisma.product.findUnique({ where: { id } })',
        options,
        errors: [{ messageId: 'missingScope' }],
      },
      {
        code: 'this.prisma.product.findMany()',
        options,
        errors: [{ messageId: 'missingWhere' }],
      },
      {
        code: 'this.prisma.product.count({ where })',
        options,
        errors: [{ messageId: 'opaqueWhere' }],
      },
      {
        code: 'tx.product.updateMany({ where: { id }, data })',
        options,
        errors: [{ messageId: 'missingScope' }],
      },
    ],
  });
});

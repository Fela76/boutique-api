'use strict';

/**
 * Règle `boutique/require-boutique-id-filter` — inspirée de
 * `smartsms/require-client-id-filter`.
 *
 * Dans un `*.repository.ts`, toute requête Prisma sur une table métier doit
 * filtrer par boutique : `where` doit contenir `boutiqueId` (ou une relation
 * parente configurée, ex. `sale` pour `saleItem`). Un oubli exposerait les
 * données d'une autre boutique dès le passage au SaaS.
 *
 * Limite connue (la même que SmartSMS) : un `where` passé par variable n'est
 * pas analysable ; la règle le signale, et on le justifie par un
 * `eslint-disable-next-line … -- <raison>`.
 */

const METHODS_WITH_WHERE = new Set([
  'findFirst',
  'findFirstOrThrow',
  'findUnique',
  'findUniqueOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'upsert',
  'delete',
  'deleteMany',
]);

function propertyName(node) {
  if (!node) return null;
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  return null;
}

function findProperty(objectExpression, name) {
  return objectExpression.properties.find(
    (p) => p.type === 'Property' && propertyName(p.key) === name,
  );
}

function whereHasScope(whereNode, keys) {
  if (whereNode.type !== 'ObjectExpression') return null;
  for (const property of whereNode.properties) {
    if (property.type === 'Property' && keys.includes(propertyName(property.key))) {
      return true;
    }
    // `AND: [{ boutiqueId }, …]` est accepté.
    if (
      property.type === 'Property' &&
      propertyName(property.key) === 'AND' &&
      property.value.type === 'ArrayExpression' &&
      property.value.elements.some(
        (el) => el && el.type === 'ObjectExpression' && whereHasScope(el, keys),
      )
    ) {
      return true;
    }
  }
  return false;
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Toute requête Prisma sur une table métier doit filtrer par boutiqueId.',
    },
    schema: [
      {
        type: 'object',
        properties: { models: { type: 'object' } },
        additionalProperties: false,
      },
    ],
    messages: {
      missingWhere:
        'Requête `{{model}}.{{method}}` sans `where` : filtrer par {{keys}}.',
      missingScope:
        'Requête `{{model}}.{{method}}` sans filtre {{keys}} dans `where`.',
      opaqueWhere:
        "`where` de `{{model}}.{{method}}` non analysable (variable) : l'écrire en littéral, ou justifier par un eslint-disable.",
    },
  },

  create(context) {
    const options = context.options[0] || {};
    const models = options.models || {};

    return {
      CallExpression(node) {
        const callee = node.callee;
        if (callee.type !== 'MemberExpression') return;
        const method = propertyName(callee.property);
        if (!METHODS_WITH_WHERE.has(method)) return;
        if (callee.object.type !== 'MemberExpression') return;
        const model = propertyName(callee.object.property);
        const keys = model ? models[model] : undefined;
        if (!keys) return;

        const data = { model, method, keys: keys.join(' ou ') };
        const arg = node.arguments[0];
        if (!arg) {
          context.report({ node, messageId: 'missingWhere', data });
          return;
        }
        if (arg.type !== 'ObjectExpression') {
          context.report({ node, messageId: 'opaqueWhere', data });
          return;
        }
        const where = findProperty(arg, 'where');
        if (!where) {
          context.report({ node, messageId: 'missingWhere', data });
          return;
        }
        const scoped = whereHasScope(where.value, keys);
        if (scoped === null) {
          context.report({ node, messageId: 'opaqueWhere', data });
        } else if (!scoped) {
          context.report({ node, messageId: 'missingScope', data });
        }
      },
    };
  },
};

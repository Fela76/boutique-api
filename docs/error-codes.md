# Codes d'erreur métier

Référence pour `boutique-web`. Source : `src/common/errors/error-code.ts`.

## Le contrat

```json
{
  "success": false,
  "error": {
    "statusCode": 422,
    "code": "PAYMENT_EXCEEDS_DEBT",
    "message": "Le client doit 15 000 GNF, pas 20 000 GNF.",
    "details": { "resteDu": 15000 },
    "error": "AppException",
    "path": "/api/v1/customers/…/payments",
    "timestamp": "2026-11-23T10:42:05.000Z"
  }
}
```

- `message` est une chaîne. Une saisie refusée porte `code: "VALIDATION_ERROR"` et `details.fields` (voir « Codes de message de saisie » plus bas).
- `code` et `details` n'existent que lorsque l'interface peut agir grâce à eux. Brancher le comportement sur `code`, jamais sur le texte de `message`.

## Codes

| Code                         | Statut    | `details`                       | Réaction attendue de l'interface                                                                  |
| ---------------------------- | --------- | ------------------------------- | ------------------------------------------------------------------------------------------------- |
| `VALIDATION_ERROR`           | 400       | `fields` : `[{ field, code }]`  | Afficher le message de chaque code sous son champ ; mettre le focus sur le premier                |
| `LOGIN_TEMPORARILY_LOCKED`   | 429       | `retryAfter` (s)                | Afficher le temps d'attente                                                                       |
| `ACCOUNT_DISABLED`           | 403 / 401 | —                               | Connexion : dire que le compte est désactivé. Session en cours : prévenir, déconnecter dans 60 s  |
| `MUST_CHANGE_PASSWORD`       | 403       | —                               | Ouvrir l'écran de changement de mot de passe                                                      |
| `DEVICE_NOT_REGISTERED`      | 403       | —                               | Proposer d'enregistrer l'appareil (admin)                                                         |
| `DEVICE_REVOKED`             | 403 / 401 | —                               | Dire que cet appareil a été retiré par l'administrateur ; rien à faire avant sa réactivation      |
| `DEVICE_LIMIT_REACHED`       | 409       | `max`                           | Dire que la boutique a trop d'appareils actifs ; l'administrateur doit en retirer                 |
| `IDENTIFIANT_ALREADY_USED`   | 409       | —                               | Surligner le champ identifiant                                                                    |
| `BARCODE_ALREADY_USED`       | 409       | `productId`                     | Lien vers le produit qui porte le code                                                            |
| `PRODUCT_NAME_EXISTS`        | 409       | `productId`, `nom`              | Ajout rapide : proposer « Ajouter du stock à ce produit », ou créer quand même (`ignorerDoublon`) |
| `PACKAGING_INVALID_QUANTITY` | 422       | —                               | Surligner la quantité du conditionnement                                                          |
| `DECIMAL_NOT_ALLOWED`        | 422       | `unit`                          | Rappeler que l'unité se compte en entiers                                                         |
| `NAME_ALREADY_USED`          | 409       | —                               | Surligner le champ nom                                                                            |
| `REASON_INVALID`             | 422       | —                               | Rendre la précision obligatoire                                                                   |
| `MOVEMENT_ALREADY_REVERSED`  | 409       | `reversedById`                  | Lien vers le mouvement d'annulation                                                               |
| `MOVEMENT_NOT_REVERSIBLE`    | 422       | —                               | Proposer d'annuler la vente liée                                                                  |
| `INVENTORY_CLOSED`           | 409       | —                               | Rafraîchir la session                                                                             |
| `INVENTORY_ALREADY_OPEN`     | 409       | `inventoryId`                   | Ouvrir la session en cours                                                                        |
| `RECEPTION_EXCEEDS_ORDERED`  | 422       | `restant`                       | Proposer la quantité restante                                                                     |
| `PRICE_REQUIRED`             | 422       | `productId`                     | Demander le prix de la ligne                                                                      |
| `PRICE_BELOW_MIN`            | 403       | `productId`, `prixMin`, `tarif` | Demander un prix plus élevé (vendeur)                                                             |
| `DISCOUNT_BELOW_MIN`         | 403       | `remiseMax`                     | Rappeler la remise maximum (vendeur)                                                              |
| `DISCOUNT_ABOVE_LIMIT`       | 403       | `plafondPct`                    | Rappeler le plafond de remise                                                                     |
| `SALE_ALREADY_CANCELLED`     | 409       | —                               | Rafraîchir la vente                                                                               |
| `PAYMENT_EXCEEDS_DEBT`       | 422       | `resteDu`                       | Proposer le montant dû exact                                                                      |
| `ANOMALY_ALREADY_RESOLVED`   | 409       | —                               | Rafraîchir la liste des ventes à vérifier                                                         |
| `EXPENSE_CANCELLED`          | 409       | —                               | Rafraîchir la dépense (déjà annulée)                                                              |
| `PURCHASE_NOT_EDITABLE`      | 409       | —                               | Achat déjà reçu, ou total sous ce qui est payé : plus modifiable                                  |
| `CANNOT_DELETE_HAS_HISTORY`  | 409       | `blockers`                      | Expliquer et proposer de désactiver à la place                                                    |
| `PAYMENT_METHOD_DISABLED`    | 422       | `moyen`                         | Choisir un autre moyen (désactivé dans les réglages)                                              |
| `IMAGE_TOO_LARGE`            | 413       | `maxKo`                         | Choisir une image plus légère                                                                     |
| `IMAGE_INVALID`              | 422       | —                               | Choisir une image jpg, png ou webp                                                                |
| `WRONG_PASSWORD`             | 403       | —                               | Redemander le mot de passe actuel                                                                 |
| `EMAIL_NOT_ALLOWED`          | 403       | —                               | Cacher le champ e-mail (réservé au patron)                                                        |
| `EMAIL_ALREADY_USED`         | 409       | —                               | Surligner le champ e-mail                                                                         |
| `EMAIL_CODE_INVALID`         | 400       | `restants`                      | Afficher « Code incorrect, X essais restants »                                                    |
| `EMAIL_CODE_EXPIRED`         | 410       | —                               | Proposer « Recevoir un nouveau code »                                                             |
| `EMAIL_CODE_TOO_MANY`        | 429       | —                               | Proposer « Recevoir un nouveau code »                                                             |
| `MAIL_UNAVAILABLE`           | 502       | —                               | « L'e-mail n'a pas pu partir, réessayez dans un instant »                                         |
| `RESET_LINK_INVALID`         | 410       | —                               | Message clair et bouton « Recevoir un nouveau lien »                                              |

Un code publié est un contrat : on ne le renomme pas.

`SUPPLIER_REQUIRED_FOR_CREDIT` a été retiré avant toute publication : le fournisseur est facultatif partout (RG-23), un achat non soldé sans fournisseur reçoit un simple avertissement côté interface.

## Codes de message de saisie

Dans `details.fields[].code` d'une erreur `VALIDATION_ERROR`. Un code publié ne se renomme pas : le web les traduit (`messages/fr.json`). `field` est le chemin du champ (`lignes.0.quantiteSaisie`). L'API ne renvoie jamais la valeur saisie.

- `text.type`
- `text.required`
- `text.too-short`
- `text.too-long`
- `text.tags`
- `name.invalid-char`
- `name.no-letter`
- `name.formula`
- `phone.invalid`
- `identifiant.invalid`
- `password.too-short`
- `password.too-long`
- `password.only-spaces`
- `password.weak`
- `password.same-as-login`
- `amount.invalid`
- `amount.min`
- `amount.max`
- `quantity.invalid`
- `quantity.min`
- `quantity.max`
- `quantity.decimals`
- `percent.invalid`
- `barcode.invalid`
- `barcode.checksum`
- `email.invalid`
- `legal-id.invalid`
- `date.invalid`
- `date.too-old`
- `date.future`
- `date.range`
- `image.invalid`
- `image.too-large`
- `object.too-large`
- Contrôles génériques : `field.unknown` (champ inconnu), `id.invalid`, `choice.invalid`, `boolean.invalid`, `list.invalid`, `list.size`, `list.duplicate`, `object.invalid`, `field.invalid`.

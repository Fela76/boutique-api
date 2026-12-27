# Règles de saisie (référence)

Une seule source par dépôt : API `src/common/validation/` · web `src/lib/validation/`. Les exemples vérifiés des deux côtés : [`regles-saisie.exemples.json`](regles-saisie.exemples.json). Décision : ADR 0012.

## Les règles par type de champ

| Type                      | Règle                                                                                                                                      | Où                                                |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| Nom de personne           | 2 à 80 caractères, lettres (tous alphabets, accents), espace, `'` `’` `-` `.`, commence par une lettre                                     | utilisateur, profil                               |
| Nom commercial            | 2 à 120, lettres, chiffres, espace et `. , - ' ’ / ( ) % + & × ° # : "`, au moins une lettre, ne commence pas par `= + - @`                | produit, catégorie, client, fournisseur, boutique |
| Unité, conditionnement    | 1 à 40, mêmes caractères que le nom commercial                                                                                             | unités, conditionnements                          |
| Texte court               | 3 à 200, une ligne, sans balise (`<b`, `</`, `<!`, `<?`)                                                                                   | motifs, précisions                                |
| Texte long                | 0 à 500 (parfois plus court : quartier 120, slogan 120), sans balise                                                                       | adresse, observations, notes                      |
| Téléphone                 | guinéen : 9 chiffres commençant par 6 ou 3 (avec ou sans `+224`, `224`, `00224`) ; étranger : `+` puis 8 à 15 chiffres. Enregistré `+224…` | clients, fournisseurs, profil, boutique           |
| Identifiant de connexion  | 3 à 32 caractères `a-z 0-9 . _ -` en minuscules, ou un téléphone                                                                           | comptes                                           |
| Nouveau mot de passe      | 8 à 128, une lettre ET un chiffre, pas que des espaces, différent de l'identifiant, jamais nettoyé                                         | création, changement, réinitialisation            |
| Mot de passe de connexion | 1 à 128 (rien n'est durci : un ancien mot de passe entre toujours)                                                                         | connexion                                         |
| Montant (GNF)             | entier ≥ 1 (ou ≥ 0 selon le champ), au plus 1 000 000 000 000                                                                              | prix, paiements, dépenses, frais                  |
| Quantité                  | au plus 3 décimales, > 0 (ou ≥ 0 pour un comptage), au plus 1 000 000 ; entière pour une unité comptée                                     | stock, achats, ventes                             |
| Pourcentage               | 0 à 100, 2 décimales au plus                                                                                                               | plafond de remise                                 |
| Code-barres               | 4 à 32 caractères `A-Z a-z 0-9 -` ; 8, 12, 13 ou 14 chiffres : clé de contrôle GS1 valide                                                  | produits, conditionnements                        |
| E-mail                    | forme valide, 120 au plus, enregistré en minuscules                                                                                        | fournisseur, boutique, e-mail de récupération     |
| Code reçu par e-mail      | exactement 6 chiffres (les espaces d'un « 123 456 » collé sont retirés) ; code de message `code.invalid`                                   | vérification de l'e-mail de récupération          |
| Identifiant ou e-mail     | « mot de passe oublié » : 3 à 120 caractères, mis sous la forme enregistrée ; aucune autre exigence (la réponse ne révèle rien)            | mot de passe oublié                               |
| RCCM / NIF                | 5 à 40 caractères `A-Z 0-9 . / -` et espace, enregistré en majuscules                                                                      | boutique                                          |
| Date d'opération          | réelle, pas avant 2020-01-01, pas dans le futur (un jour de tolérance)                                                                     | achats, dépenses, réceptions                      |
| Date de filtre            | réelle, entre 2020-01-01 et 2100-12-31 (le futur est permis) ; « du » ne dépasse pas « au »                                                | listes, rapports                                  |
| Date de péremption        | réelle, pas avant 2020-01-01, dans 10 ans au plus                                                                                          | produits, réceptions                              |
| Recherche                 | 100 caractères au plus                                                                                                                     | toutes les recherches                             |
| Image                     | JPG, PNG ou WebP (vérifié par les premiers octets), poids limité ; SVG refusé                                                              | produit, logo, photo de profil                    |

## Les erreurs

`VALIDATION_ERROR` (400) : `details.fields = [{ field, code }]`. Les codes sont listés dans `error-codes.md` (« Codes de message de saisie ») et traduits côté web (`messages/fr.json`, section `saisie.codes`).

## À la saisie, côté web

- Un champ « montant » n'accepte que des chiffres : « 12 000 GNF » collé devient `12000`. Un champ « quantité » accepte une virgule et 3 décimales. Un champ « téléphone » accepte chiffres, `+`, espaces, points, tirets, parenthèses.
- Un champ texte a une longueur maximale. Le message d'erreur s'affiche **sous le champ**, le bouton reste actif et dit ce qui manque.
- Un refus de l'API (`VALIDATION_ERROR`) est posé sous le champ concerné.

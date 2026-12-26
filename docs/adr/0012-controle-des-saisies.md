# 0012 — Contrôle des saisies

**Statut** : accepté, 26/12/2026 (référence des règles : `docs/reference/regles-saisie.md`).

## Contexte

Les champs de saisie étaient contrôlés de façon inégale : un nom d'un caractère, un téléphone « abc », un montant à un milliard de milliards, un code-barres inventé, ou un texte commençant par `=` (formule Excel dans un export) pouvaient entrer. Une donnée mauvaise entrée dans la base y reste, et revient dans les rapports, les exports, les étiquettes et la synchronisation hors ligne.

## Décision

1. **Ne jamais faire confiance à la saisie.** L'API BLOQUE (c'est elle qui garantit les données) ; le web GUIDE (il empêche de taper l'impossible et dit pourquoi, sous le champ). Les deux appliquent **le même catalogue**.
2. **Un seul catalogue par dépôt** : `src/common/validation/` (API) et `src/lib/validation/` (web). Toutes les règles y sont, par TYPE de champ (nom de personne, nom commercial, texte court, téléphone, identifiant, mot de passe, montant, quantité, pourcentage, code-barres, e-mail, RCCM/NIF, dates, image). Un DTO n'écrit jamais sa propre règle : il porte un décorateur du catalogue.
3. **Nettoyer avant de juger** : Unicode NFC, caractères de contrôle et invisibles retirés, espaces de bord retirés et espaces multiples réduits. Le mot de passe n'est jamais nettoyé.
4. **Erreur stable** : `VALIDATION_ERROR` (HTTP 400) avec `details.fields = [{ field, code }]`. Le code (`phone.invalid`, `name.no-letter`…) est un contrat : le web le traduit sous le bon champ ; le message ne cite jamais la valeur saisie.
5. **Forme enregistrée** : téléphone `+224XXXXXXXXX` (étranger `+…` accepté) ; identifiant en minuscules (ou les 9 chiffres d'un téléphone) ; e-mail en minuscules ; RCCM/NIF en majuscules.
6. **Données anciennes** : un champ que l'utilisateur ne modifie pas n'est jamais refusé. Le web n'envoie que les champs modifiés (fiche produit, boutique, profil) ; la connexion ne durcit rien (un ancien mot de passe de 6 caractères entre toujours). Seul un NOUVEAU mot de passe suit la règle (8 à 128, une lettre ET un chiffre).
7. **Synchronisation hors ligne** : une opération déjà en file qui viole les règles est rejetée (`REJETEE`, `VALIDATION_ERROR`), jamais appliquée en silence.
8. **Exports** : toute cellule texte passe par `safeCell` (neutralise `= + - @`).
9. **Images** : JPG, PNG, WebP reconnus par leurs premiers octets ; SVG refusé.
10. **Un fichier d'exemples commun** : `docs/reference/regles-saisie.exemples.json`, identique dans les deux dépôts, rejoué par un test de chacun. Une règle qui change = ce fichier change des deux côtés, sinon un test échoue.

## Conséquences

- Plafonds uniques : montant 1 000 000 000 000 GNF (`MAX_AMOUNT`), quantité 1 000 000.
- Les codes-barres de 8, 12, 13 ou 14 chiffres doivent avoir une clé de contrôle GS1 valide : un code inventé est refusé (les produits anciens avec un mauvais code restent modifiables tant qu'on ne touche pas au code).
- Les téléphones existants ne sont pas réécrits en base ; ils sont normalisés à la prochaine modification de la fiche.

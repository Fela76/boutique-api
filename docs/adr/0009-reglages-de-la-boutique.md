# 0009 — Réglages de la boutique

**Statut** : accepté, 19/12/2026.

## Contexte

La page Réglages affichait la boutique et le profil sans permettre de les modifier. Le commerçant veut régler lui-même son identité (nom, logo, contacts, RCCM/NIF), son reçu, ses moyens de paiement, et que tout cela suive partout : menu, reçu, exports, caisse, y compris hors ligne.

## Décision

- **Stockage** : de nouvelles colonnes sur `boutiques` (et `photo_url`, `telephone` sur `users`), pas une table `boutique_settings`. Il n'y a qu'une ligne par boutique : pas de jointure, un `PATCH /boutique` et un audit plus simples. Chaque colonne a une valeur par défaut qui garde le comportement d'avant (tous les moyens de paiement actifs, ticket de 80 mm, reçu inchangé). Migration additive uniquement.
- **Droits** : l'admin (`boutique.write`) modifie ; le vendeur lit ce qui sert à vendre et à imprimer le reçu. `GET /boutique` ne lui donne jamais l'e-mail, ni RCCM/NIF tant que le reçu ne les affiche pas. Chacun modifie son propre profil (`PATCH /auth/me`).
- **Audit** : chaque `PATCH /boutique` écrit une ligne `boutique.update` avec `avant` et `apres` des seuls champs qui changent, dans la même transaction. Un logo n'y est jamais copié (« (image) »). Le changement d'identifiant écrit `user.identifiant`.
- **Logo et photo** : l'image est recadrée en carré et compressée sur l'appareil (logo ≤ 512 px et 150 Ko, photo ≤ 256 px et 60 Ko), puis envoyée au service d'images (Cloudinary, comme les produits). Sans Cloudinary, l'image reste en base et l'API n'accepte que 40 Ko. **Le logo n'est jamais dans `/sync/pull`** : il peut peser lourd ; hors ligne il vient de la dernière lecture de `GET /boutique` gardée sur l'appareil.
- **Hors ligne** : `/sync/pull` copie sur l'appareil (Dexie) le nom, les contacts, les cases du reçu, la largeur du ticket, le message, les moyens de paiement et le numéro marchand. Le reçu et l'encaissement marchent sans réseau.
- **Moyens de paiement** : un moyen désactivé est refusé par l'API à l'encaissement (`PAYMENT_METHOD_DISABLED`). Une vente déjà encaissée hors ligne avec un moyen désactivé depuis est **gardée** (on ne défait pas un encaissement) et marquée « à vérifier » (type `MODIFICATION_CONCURRENTE`). La caisse ne propose plus que les moyens actifs.
- **Identifiant** : le mot de passe actuel est exigé, l'unicité est vérifiée sur toute la plateforme (`IDENTIFIANT_ALREADY_USED`), la session en cours continue.
- **Nom du logiciel** : « Boutik » (provisoire) n'est pas un réglage de la boutique. Il vit dans `boutique-web/src/lib/app-info.ts` (manifeste PWA, titre, logo de l'application, reçu par défaut).
- **Apparence** : thème et taille du texte restent **sur l'appareil** (comme le thème avant) : ce n'est pas une donnée de la boutique, pas d'API ni d'audit.

## Conséquences

- Les réglages se modifient en ligne ; hors ligne, l'enregistrement dit pourquoi il échoue.
- Le logo d'un vendeur hors ligne n'apparaît que s'il a déjà été lu une fois sur l'appareil.
- Une nouvelle option de réglage = une colonne, un champ du `PATCH`, un champ de `/sync/pull` si elle sert hors ligne, une case dans l'écran.

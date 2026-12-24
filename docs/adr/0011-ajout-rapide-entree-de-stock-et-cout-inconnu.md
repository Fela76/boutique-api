# 0011 — Ajout rapide, entrée de stock et coût inconnu

**Statut** : accepté, 24/12/2026 (PRD : AJR-01 à AJR-07, RG-27 à RG-29).

## Contexte

Le commerçant reçoit de la marchandise sans l'avoir passée par « fiche → achat → réception », et un vendeur trouve parfois en rayon un produit que le catalogue ne connaît pas. Il faut pouvoir photographier un produit, dire combien il y en a, et le vendre, sans casser le circuit des achats ni fausser le bénéfice.

## Décision

- **Un mouvement `ENTREE`**, avec deux motifs : `STOCK_DE_DEPART` (le produit vient d'être créé avec sa quantité) et `ARRIVAGE` (du stock arrive sans achat). Il passe par le `StockLedger` comme tout mouvement (ADR 0004), s'annule (RG-25), est audité (`stock.entree`) et n'est **jamais compté comme une perte** : les pertes ne comptent que `SORTIE` et `CORRECTION`.
- **Ajouter un produit** (`POST /quick-add/products`) crée la fiche et son stock de départ dans **la même transaction** (`ProductsRepository.create` accepte un crochet exécuté dans la transaction de création). Un envoi répété avec le même `id` ne crée ni ne compte rien deux fois.
- **Ajouter du stock** (`POST /quick-add/stock`) : pour le patron **avec un prix payé**, c'est un vrai achat « arrivé et payé en espèces » (`PurchasesService.create`, origine `AJOUT_RAPIDE`, réception immédiate) : le coût de revient et la dette fournisseur restent justes (ADR 0008). Sans prix, ou pour un vendeur, c'est un mouvement `ENTREE` « Arrivage » et le produit est signalé « À compléter ».
- **Coût inconnu** : `products.cout_connu` (vrai par défaut : les produits et ventes d'avant ne changent pas) et `sale_items.cout_connu`. Un produit sans prix d'achat est créé `cout_connu = false` ; la ligne de vente copie ce drapeau. Le bénéfice **exclut** les lignes au coût inconnu au lieu de les compter à coût zéro, et les rapports disent sur quelle part des ventes il est calculé (`beneficeSurPct`, `margeSurPct`). Une réception, ou un prix d'achat saisi sur la fiche, rend le coût connu.
- **« À compléter »** : `products.a_completer`. Le drapeau se pose à l'ajout rapide (coût inconnu, seuil vide, ajouté par un vendeur, arrivage sans prix) et se retire seul quand le prix d'achat et le seuil sont renseignés, ou à la main (« C'est bon »).
- **Seuil proposé par défaut** : `boutiques.seuil_par_defaut` (0 = aucun), appliqué aux produits ajoutés sans seuil. Réglage via `GET/PATCH /quick-add/settings`, sans toucher à la réponse existante de `/boutique`.
- **Droits** : `products.quick-create` et `stock.quick-add`, donnés au patron et au vendeur. Un vendeur ne peut envoyer ni prix d'achat, ni prix de vente, ni minimums, ni fournisseur : l'API répond 403 même si on les envoie à la main, et `/sync/pull` ne lui montre aucun coût.
- **Hors ligne** : les opérations `product.quick-create` et `stock.quick-add` passent par `/sync/push` (ADR 0005), dans l'ordre, idempotentes par `op_id`. Le web applique l'effet sur la copie de l'appareil (produit vendable tout de suite, stock mis à jour).

## Migration

Additive seulement : trois valeurs d'énumération (`ALTER TYPE … ADD VALUE`) et cinq colonnes avec valeur par défaut. Aucune donnée existante n'est modifiée. PostgreSQL 12 ou plus est nécessaire (valeurs d'énumération dans une migration transactionnelle).

## Ordre de mise en ligne

Le web d'abord, puis l'API : le web accepte déjà le type `ENTREE` quand il arrive (sa validation des mouvements est stricte : un téléphone resté sur l'ancienne version planterait sur le premier mouvement `ENTREE`). Après la mise en ligne, fermer complètement l'application sur le téléphone et la rouvrir.

## Conséquences

- Le stock peut entrer sans achat, mais jamais sans trace : chaque entrée est un mouvement visible, annulable et audité.
- Les produits ajoutés vite ne faussent plus le bénéfice : tant que leur coût est inconnu, il est mis de côté et dit.
- « À commander » ne change pas : un produit ajouté vite avec un seuil y apparaît comme les autres.

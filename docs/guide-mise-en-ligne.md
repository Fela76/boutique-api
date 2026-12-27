# Guide pas à pas : Boutik en ligne (Neon + Render + Vercel + images)

Écrit pour le commerçant et son aide. Ordre à suivre : **1. Neon (base) → 2. Render (API) → 3. Vercel (site) → 4. Relier → 5. Images → 6. Vérifier.**
Rien n'est cassé si on s'arrête entre deux étapes : on peut reprendre le lendemain.

Les trois adresses à noter au fil du guide (un bloc-notes suffit, **ne les envoyez à personne**) :

| Nom           | D'où elle vient | Sert à                            |
| ------------- | --------------- | --------------------------------- |
| `URL_POOLEE`  | Neon, étape 1   | l'API (travail de tous les jours) |
| `URL_DIRECTE` | Neon, étape 1   | les migrations et les sauvegardes |
| `URL_API`     | Render, étape 2 | le site Vercel qui parle à l'API  |
| `URL_SITE`    | Vercel, étape 3 | l'API (autorise le site)          |

---

## Avant de commencer

- Les deux dossiers `boutique-api` et `boutique-web` doivent être **sur GitHub** (un dépôt chacun, privés). Render et Vercel lisent le code depuis GitHub. Si ce n'est pas fait, dites-le : on le fait ensemble avant tout.
- Une carte bancaire sera demandée par Render (offre payante conseillée, voir étape 2).
- Branche à déployer : `main` (ou `develop` pour un premier essai).

---

## 1. Neon : la base de données

1. Allez sur **neon.tech**, créez un compte (« Sign up », avec Google ou e-mail).
2. **Create project** : nom `boutik`, version de Postgres la plus récente, **région la plus proche de la Guinée** (Europe, par exemple _Frankfurt_ ou _Paris_ s'il y en a). Cliquez « Create ».
3. Sur la page du projet, bouton **Connect**. Une fenêtre montre une adresse de connexion.
   - Case **« Connection pooling » cochée** → copiez l'adresse : c'est `URL_POOLEE` (le nom du serveur contient `-pooler`).
   - Décochez la case → copiez la nouvelle adresse : c'est `URL_DIRECTE` (sans `-pooler`).
   - Les deux ressemblent à `postgresql://utilisateur:motdepasse@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require`.
4. Gardez-les dans un gestionnaire de mots de passe. **Elles contiennent le mot de passe de la base.**
5. Les tables seront créées toutes seules au premier démarrage de l'API (étape 2) : vous n'avez rien à faire dans Neon d'autre.

À savoir : Neon gratuit met la base en veille après 5 minutes sans appel ; le premier appel du matin prend 1 à 3 secondes de plus. L'offre payante supprime cette attente et garde l'historique plus longtemps (sauvegarde par retour en arrière).

---

## 2. Render : l'API

### Créer le service

1. **render.com** → créer un compte → **New +** → **Web Service**.
2. Connectez GitHub, choisissez le dépôt **boutique-api**.
3. Réglages :
   - **Name** : `boutik-api`
   - **Region** : la même zone que Neon (Frankfurt, par exemple).
   - **Branch** : `main`.
   - **Runtime / Language** : **Docker** (le fichier `Dockerfile` est déjà prêt ; ne mettez aucune commande de build).
   - **Instance Type** : **Starter** (environ 7 $/mois). L'offre gratuite s'endort après 15 minutes et met près d'une minute à se réveiller : mauvais pour une boutique.
4. **Advanced → Health Check Path** : `/api/health`.
5. **Environment Variables** (bouton « Add Environment Variable », une par ligne) :

| Variable            | Valeur                                                                          |
| ------------------- | ------------------------------------------------------------------------------- |
| `NODE_ENV`          | `production`                                                                    |
| `DATABASE_URL`      | `URL_POOLEE`                                                                    |
| `DIRECT_URL`        | `URL_DIRECTE`                                                                   |
| `JWT_ACCESS_SECRET` | une longue phrase au hasard, **32 caractères minimum** (voir astuce ci-dessous) |
| `SWAGGER_ENABLED`   | `false`                                                                         |
| `WEB_ORIGIN`        | pour l'instant `https://temporaire.example.com` ; on le corrige à l'étape 4     |

Ne mettez **pas** `PORT` : Render le fournit tout seul.
Astuce pour le secret : dans PowerShell, `[Convert]::ToBase64String((1..48 | % { Get-Random -Max 256 }))`. 6. **Create Web Service**. Render construit l'image (5 à 10 minutes la première fois). 7. Au démarrage, le conteneur applique les migrations sur Neon (`prisma migrate deploy`) : c'est ainsi que les tables naissent. Dans l'onglet **Logs**, vous devez voir les migrations passer, puis l'API démarrer. 8. Notez l'adresse en haut de la page (`https://boutik-api-xxxx.onrender.com`) : c'est `URL_API`. 9. Test : ouvrez `URL_API/api/health` dans le navigateur → réponse « ok ».

### Créer le premier administrateur (une seule fois)

L'image de Render ne contient pas l'outil du seed. On le lance **depuis votre ordinateur**, vers Neon :

1. Ouvrez PowerShell dans le dossier `boutique-api`.
2. Collez (en remplaçant les valeurs ; ces variables n'existent que dans cette fenêtre, rien n'est écrit sur le disque) :

```powershell
$env:DATABASE_URL = "URL_DIRECTE"
$env:DIRECT_URL = "URL_DIRECTE"
$env:SEED_BOUTIQUE_NOM = "Nom de la boutique"
$env:SEED_ADMIN_NOM = "Nom de l'administrateur"
$env:SEED_ADMIN_IDENTIFIANT = "identifiant"
$env:SEED_ADMIN_MOT_DE_PASSE = "Provisoire2026"
$env:SEED_PROFIL = "ELECTRONIQUE"
npm run seed
```

**`SEED_PROFIL`** choisit les unités, catégories et dépenses de départ (ADR 0013). **Pour le client (électronique et électroménager) : `ELECTRONIQUE`.** Pour une alimentation générale : `GENERAL` (ou ne rien mettre). Le profil ne se change plus ensuite ; le patron peut en revanche tout renommer, désactiver ou compléter.

3. Fermez la fenêtre PowerShell. L'administrateur changera ce mot de passe à sa première connexion.

---

## 3. Vercel : le site

1. **vercel.com** → compte (avec GitHub) → **Add New… → Project**.
2. Importez le dépôt **boutique-web**.
3. Réglages : **Framework Preset = Next.js** (détecté seul). **Install Command** : laissez vide (Vercel voit `pnpm-lock.yaml`). Racine : `./`.
4. **Environment Variables** :

| Variable      | Valeur                                                                                          |
| ------------- | ----------------------------------------------------------------------------------------------- |
| `BACKEND_URL` | `URL_API` (par exemple `https://boutik-api-xxxx.onrender.com`), **sans** `/api` ni `/` à la fin |

Regardez aussi `boutique-web/.env.example` : toute autre variable listée là, qui n'est pas facultative, doit être ajoutée de la même façon. 5. **Deploy**. En 2-3 minutes, Vercel donne l'adresse du site : `https://boutik-xxxx.vercel.app` = `URL_SITE`. 6. Nom de domaine à vous (facultatif) : **Settings → Domains → Add**, puis suivez les deux lignes DNS affichées chez votre vendeur de domaine.

---

## 4. Relier les deux

1. Sur **Render** → `boutik-api` → **Environment** : changez `WEB_ORIGIN` en `URL_SITE` (avec `https://`, sans `/` final). Sauvegardez : Render redémarre l'API.
2. Ouvrez `URL_SITE` : la page de connexion s'affiche. Connectez-vous avec l'administrateur de l'étape 2, changez son mot de passe.
3. Sur un téléphone (Chrome) : ouvrez `URL_SITE`, menu ⋮ → **Ajouter à l'écran d'accueil**.

---

## 5. Les images des produits (Cloudinary)

Comment ça marche : le téléphone réduit la photo, l'envoie avec le produit, et **l'API l'envoie à Cloudinary** ; seule l'adresse de l'image est gardée en base. Si Cloudinary n'est pas réglé ou ne répond pas, la photo reste dans la base comme avant : la boutique n'est jamais bloquée. Ça marche aussi pour une photo prise **sans Internet** : elle part à Cloudinary quand le produit est synchronisé.

À faire :

1. **cloudinary.com** → « Sign up for free » → créer le compte.
2. Une fois connecté : **Dashboard** (ou « Programmable Media » → « Dashboard ») → **Go to API Keys** / « Product Environment Credentials ». Notez les trois valeurs : `Cloud name`, `API Key`, `API Secret` (cliquez sur l'œil pour voir le secret ; **il ne se partage pas**).
3. Sur **Render** → `boutik-api` → **Environment** → ajoutez trois variables :

| Variable                | Valeur           |
| ----------------------- | ---------------- |
| `CLOUDINARY_CLOUD_NAME` | votre Cloud name |
| `CLOUDINARY_API_KEY`    | votre API Key    |
| `CLOUDINARY_API_SECRET` | votre API Secret |

4. Sauvegardez : Render redémarre l'API.
5. Test : dans l'application, ajoutez ou modifiez un produit avec une photo. Dans Cloudinary → **Assets** → dossier `boutik/produits`, la photo apparaît.

Les produits qui ont déjà une photo dans la base **gardent leur photo** ; elle partira sur Cloudinary la prochaine fois qu'on la change.

Le plan gratuit de Cloudinary suffit largement pour un catalogue de boutique.

---

## 6. Vérifier que tout marche

Suivez ensuite `docs/liste-de-controle-ouverture.md` case par case. Les essentiels :

- `URL_API/api/health` répond « ok ».
- Connexion, une vente, puis la même vente **sans Internet** (mode avion) : elle part toute seule au retour du réseau.
- Une vente d'essai annulée ensuite avec le motif « essai ».

## 7. Sauvegardes

- **Neon** garde l'historique et permet de revenir en arrière (Branches → Restore) : première protection.
- En plus, une sauvegarde chiffrée à vous : `npm run sauvegarder` (voir `docs/mise-en-service.md`, section 4). Elle demande `pg_dump` sur l'ordinateur qui la lance ; il faut donc l'installer (PostgreSQL Client Tools) avant. Gardez la phrase secrète dans un coffre.

## En cas de problème

| Symptôme                                | Où regarder                                                                       |
| --------------------------------------- | --------------------------------------------------------------------------------- |
| Render « Deploy failed »                | onglet **Logs** ; une variable manquante est nommée dans l'erreur                 |
| Le site affiche une erreur de connexion | `BACKEND_URL` sur Vercel (adresse exacte, sans `/api`), puis `URL_API/api/health` |
| Premier appel du matin très lent        | Neon gratuit ou Render gratuit en veille : passer à l'offre payante               |
| Message « origine non autorisée »       | `WEB_ORIGIN` sur Render ≠ adresse exacte du site                                  |

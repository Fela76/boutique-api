# 0014 — Récupération du mot de passe par e-mail (patron)

**Statut** : accepté, 27/12/2026 (PRD : REC-01 à REC-08). Partie web : `boutique-web/docs/adr/0014-recuperation-mot-de-passe-par-email.md`.

## Contexte

Un compte n'avait ni e-mail ni moyen de récupération : le patron réinitialise le mot de passe d'un vendeur (`POST /users/:id/reset-password`), mais si c'est le **patron** qui oublie le sien, personne ne peut le débloquer. L'API n'envoyait aucun e-mail.

## Décision

1. **Patron seulement.** Seul un compte `ADMIN` a un e-mail de récupération ; l'API refuse (`EMAIL_NOT_ALLOWED`, 403) d'en enregistrer ou lire un pour un vendeur. Pas de codes de secours.
2. **Données (migration additive `20261227120000_mot_de_passe_oublie`)** : `users.email` (unique, en minuscules) et `users.email_verified_at` ; table `email_verifications` (adresse en attente, empreinte du code, essais, expiration) ; table `password_reset_tokens` (`user_id`, `token_hash`, `expires_at`, `used_at`, `created_at`). `users.email` ne reçoit l'adresse **qu'une fois le code validé** : une adresse jamais vérifiée ne bloque personne et ne sert à rien.
3. **Vérification de l'adresse** : mot de passe actuel exigé ; code à 6 chiffres (`crypto.randomInt`) valable 10 minutes, 5 essais puis nouveau code ; stocké en **HMAC-SHA256** (secret de l'API, lié au compte et à l'adresse), comparé à temps constant. Un changement d'adresse prévient l'ancienne adresse vérifiée (sans écrire la nouvelle en clair). 5 demandes de code par heure et par compte.
4. **« Mot de passe oublié »** (`POST /auth/forgot-password`, public) : réponse **toujours identique** (même code HTTP, même texte) pour compte inconnu, vendeur, patron sans e-mail, e-mail non vérifié, compte désactivé. La recherche du compte et l'envoi se font **après la réponse** (`setImmediate`) : le temps de réponse ne dit rien ; une erreur d'envoi est journalisée sans jeton ni adresse. Limites : 3 par heure par compte (même identifiant écrit autrement = même compte), 10 par heure par adresse.
5. **Le lien** : jeton de 32 octets aléatoires (`crypto.randomBytes`, base64url), **seule son empreinte SHA-256 est gardée**, valable 30 minutes, à usage unique ; un nouveau lien annule les anciens. Il est construit avec `WEB_URL` (configuration), **jamais avec l'en-tête Host**, sous la forme `WEB_URL/reinitialiser-mot-de-passe#jeton=…` : **le jeton est dans le fragment**, que le navigateur n'envoie jamais au serveur. Il ne peut donc apparaître ni dans les journaux de Vercel, ni dans ceux de Render, ni dans ceux du proxy web (un `?jeton=` ne se masque pas côté Vercel). L'API le reçoit seulement dans le corps d'un POST ; Pino masque `req.body.jeton` et `req.body.code`.
6. **Réinitialisation** (`POST /auth/reset-password`, 10 par heure par adresse) : en **une transaction** : le lien est marqué utilisé (refus s'il l'est déjà ou a expiré, même si deux demandes arrivent ensemble), le mot de passe change (règle du catalogue, différent de l'identifiant), `doit_changer_mdp` passe à faux, le blocage de connexion est levé, **toutes les sessions sont fermées** (leurs jetons de renouvellement ne marchent plus), les autres liens sont annulés, l'audit est écrit (`user.password-reset`, sans donnée sensible). Puis un e-mail de confirmation part (date, heure, téléphone de la boutique).
7. **Envoi** : un port `IMailSender` (`src/common/mail`) et deux adaptateurs choisis par `MAIL_PROVIDER` : `console` (défaut ; développement et tests, l'e-mail est écrit dans les journaux et gardé en mémoire pour les tests) et `brevo` (API HTTP transactionnelle, délai de 8 s, une nouvelle tentative). `brevo` sans `BREVO_API_KEY` ou `MAIL_FROM_EMAIL` : **démarrage refusé** avec un message clair. E-mails en français, lisibles sur téléphone, avec le nom et le logo (https) de la boutique et une version texte.

## Conséquences

- **Sessions** : la session et le jeton de renouvellement sont coupés tout de suite ; un jeton d'accès déjà émis vit encore au plus `JWT_ACCESS_TTL_SECONDS` (15 minutes), comme après une déconnexion ou un changement de mot de passe ordinaires. Durcir cela = faire refuser par `SessionActiveGuard` toute session révoquée (non fait : ce serait un changement de comportement des sessions).
- **Hors ligne** : voir l'ADR web. Un appareil hors ligne garde l'ancienne empreinte jusqu'à sa prochaine connexion au serveur (7 jours au plus).
- **Limite par adresse** : derrière Vercel puis Render, l'API voit l'adresse du serveur web, pas celle du visiteur : les 10 par heure sont partagées. Sur le VPS (Caddy devant l'API), elles deviennent par visiteur. La limite par compte (3 par heure) protège dans tous les cas la boîte du patron.
- **Délivrabilité** : sans nom de domaine vérifié (SPF, DKIM, DMARC), les e-mails risquent d'arriver dans les spams ; à régler avant la livraison (`docs/mise-en-service.md`, section 3 ter).
- Un vendeur qui oublie son mot de passe reste débloqué par le patron (CPT-04).

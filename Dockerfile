# --- Construction ---
FROM node:24-alpine AS build
WORKDIR /app
# openssl : Prisma s'en sert pour choisir son moteur (sans lui, il se trompe de version).
RUN apk add --no-cache openssl
# HUSKY=0 : pas de hook Git dans l'image. Les scripts d'installation restent
# actifs : bcrypt en a besoin pour son binaire natif.
ENV HUSKY=0
COPY package.json package-lock.json ./
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

# --- Exécution ---
FROM node:24-alpine
WORKDIR /app
RUN apk add --no-cache openssl
# La ligne de commande Prisma n'est qu'un outil de développement : `npm prune` l'a retirée
# de l'image, or le démarrage applique les migrations. On l'installe donc ici, à la
# même version que le client (voir package-lock.json).
RUN npm install -g prisma@5.22.0
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY package.json ./
USER node
EXPOSE 3000
# Les migrations sont appliquées avant le démarrage, sur l'URL directe Neon.
CMD ["sh", "-c", "prisma migrate deploy && node dist/main"]

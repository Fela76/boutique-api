-- Chaque navigateur installé est relié à une fiche appareil par un identifiant d'installation.
-- Colonne facultative : les fiches existantes (créées à la main) restent valables, sans identifiant.
ALTER TABLE "devices" ADD COLUMN "installation_id" TEXT;

CREATE UNIQUE INDEX "devices_boutique_id_installation_id_key" ON "devices"("boutique_id", "installation_id");

-- Couper les sessions d'un appareil révoqué : retrouver vite celles qui lui sont liées.
CREATE INDEX "user_sessions_device_id_idx" ON "user_sessions"("device_id");

-- Suppressions par l'admin : une pierre tombale par fiche supprimée, pour que les appareils
-- l'effacent de leur copie. Ajoute une table ; ne supprime ni ne modifie aucune donnée existante.
CREATE TABLE "deleted_records" (
    "id" UUID NOT NULL,
    "boutique_id" UUID NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "deleted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "change_seq" BIGINT NOT NULL DEFAULT nextval('change_seq'::regclass),

    CONSTRAINT "deleted_records_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "deleted_records_boutique_id_change_seq_idx" ON "deleted_records"("boutique_id", "change_seq");

ALTER TABLE "deleted_records" ADD CONSTRAINT "deleted_records_boutique_id_fkey" FOREIGN KEY ("boutique_id") REFERENCES "boutiques"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

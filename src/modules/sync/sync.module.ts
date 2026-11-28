import { Module } from '@nestjs/common';

/**
 * Synchronisation — coquille, étape 5. Règles SYN-01 à SYN-15.
 * `POST /sync/push` : chaque opération dans sa transaction, qui commence par
 * l'insertion dans `sync_operations` (op_id unique = idempotence).
 * `GET /sync/pull` : à l'étape 5, ajouter la séquence `change_seq` par une
 * migration éditée à la main (voir prisma/schema.prisma).
 */
@Module({})
export class SyncModule {}

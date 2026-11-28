import { Module } from '@nestjs/common';

/**
 * Journal d'audit — coquille, étape 6. Écrit dans la même transaction que
 * l'opération (vente, annulation, correction, prix, comptes).
 */
@Module({})
export class AuditLogsModule {}

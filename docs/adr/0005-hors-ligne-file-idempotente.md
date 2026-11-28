# 0005 — Hors ligne par file d'attente idempotente

**Statut** : accepté, 23/11/2026 (PRD : section 7, SYN-01 à SYN-15).

## Décision

- L'appareil écrit chaque opération dans IndexedDB et dans une file (`outbox`), avec un `op_id` UUID.
- `POST /sync/push` applique chaque opération dans sa transaction, qui commence par l'insertion dans `sync_operations` (clé `op_id`). Un `op_id` déjà vu renvoie le résultat enregistré.
- Une vente déjà faite au client est toujours acceptée ; un conflit crée une anomalie « à vérifier ».

## Conséquences

- Aucune vente dupliquée, même si l'envoi est répété.
- Les routes HTTP et la synchronisation appellent les mêmes services.

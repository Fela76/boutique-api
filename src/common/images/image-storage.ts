/** Où part la photo d'un produit : l'API ne garde que l'adresse rendue. */
export interface IImageStorage {
  /**
   * Reçoit une image « data:image/… » et rend l'adresse à garder en base.
   * Si le service d'images n'est pas réglé ou en panne, rend l'image telle
   * quelle : la vente et le catalogue ne doivent jamais attendre une photo.
   */
  store(dataUrl: string): Promise<string>;
}

export const IMAGE_STORAGE = Symbol('IMAGE_STORAGE');

/** Vrai pour une image encore à envoyer (photo prise sur l'appareil). */
export function isDataImage(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.startsWith('data:image/');
}

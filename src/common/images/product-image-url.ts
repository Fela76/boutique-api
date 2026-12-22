import { isDataImage } from './image-storage';

/** Début de l'adresse d'une photo servie par l'API (jamais enregistrée en base). */
export const PRODUCT_IMAGE_PATH = '/api/products/';

/**
 * Empreinte courte d'une image « data: » : change quand la photo change, sans lire toute la chaîne.
 * Elle sert de version dans l'adresse, donc le navigateur peut garder l'image pour toujours.
 */
function imageVersion(dataUrl: string): string {
  const n = dataUrl.length;
  const sample = [0.25, 0.5, 0.75, 1]
    .map((p) =>
      dataUrl.slice(Math.max(0, Math.floor(n * p) - 8), Math.floor(n * p)),
    )
    .join('');
  let h = 0;
  for (const c of sample) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  return `${n.toString(36)}${(h >>> 0).toString(36)}`;
}

/**
 * Ce que l'API annonce comme « image » d'un produit : une photo gardée en base (« data: », 60 Ko)
 * devient une adresse courte versionnée ; une adresse Cloudinary ou un chemin du web reste telle
 * quelle. Ainsi les listes et `/sync/pull` ne portent jamais les octets de la photo.
 */
export function productImageUrl(
  productId: string,
  stored: string | null | undefined,
): string | null {
  if (stored === null || stored === undefined) return null;
  if (!isDataImage(stored)) return stored;
  return `${PRODUCT_IMAGE_PATH}${productId}/image?v=${imageVersion(stored)}`;
}

/** Vrai pour une adresse produite par `productImageUrl` : le web la renvoie telle quelle, ce n'est pas une nouvelle photo. */
export function isServedProductImage(
  value: string | null | undefined,
): boolean {
  return typeof value === 'string' && value.startsWith(PRODUCT_IMAGE_PATH);
}

/** Lit une image « data: » base64 : type et octets. */
export function decodeDataImage(
  dataUrl: string,
): { mime: string; bytes: Buffer } | null {
  const m = /^data:(image\/[a-z+.-]+);base64,(.+)$/s.exec(dataUrl);
  if (m === null || m[1] === undefined || m[2] === undefined) return null;
  return { mime: m[1], bytes: Buffer.from(m[2], 'base64') };
}

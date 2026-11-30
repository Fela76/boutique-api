import bwipjs from 'bwip-js';
import { isValidEan13 } from '../ean13';

/** Une erreur que l'utilisateur peut comprendre : ce code ne peut pas être dessiné. */
export class BarcodeRenderError extends Error {}

/**
 * Dessine le code-barres en PNG. Un code EAN-13 valide donne un vrai EAN-13
 * (lisible par tout lecteur de caisse) ; tout autre code (code d'un fabricant
 * étranger, code court) est dessiné en Code 128, qui accepte les caractères ASCII.
 */
export async function renderBarcode(code: string): Promise<Buffer> {
  try {
    return await bwipjs.toBuffer({
      bcid: isValidEan13(code) ? 'ean13' : 'code128',
      text: code,
      scale: 3,
      height: 12,
      includetext: true,
      textxalign: 'center',
    });
  } catch {
    throw new BarcodeRenderError(
      `Le code « ${code} » ne peut pas être dessiné en code-barres.`,
    );
  }
}

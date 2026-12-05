import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.validation';
import type { IImageStorage } from './image-storage';

const FOLDER = 'boutik/produits';
const TIMEOUT_MS = 15_000;

/** Envoie les photos à Cloudinary (envoi signé, sans dépendance supplémentaire). */
@Injectable()
export class CloudinaryImageStorage implements IImageStorage {
  private readonly logger = new Logger(CloudinaryImageStorage.name);

  constructor(private readonly config: ConfigService<Env, true>) {}

  async store(dataUrl: string): Promise<string> {
    const cloud = this.config.get('CLOUDINARY_CLOUD_NAME', { infer: true });
    const key = this.config.get('CLOUDINARY_API_KEY', { infer: true });
    const secret = this.config.get('CLOUDINARY_API_SECRET', { infer: true });
    if (cloud === '' || key === '' || secret === '') return dataUrl;

    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHash('sha1')
      .update(`folder=${FOLDER}&timestamp=${timestamp}${secret}`)
      .digest('hex');
    const body = new FormData();
    body.set('file', dataUrl);
    body.set('folder', FOLDER);
    body.set('timestamp', timestamp);
    body.set('api_key', key);
    body.set('signature', signature);
    try {
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${cloud}/image/upload`,
        { method: 'POST', body, signal: AbortSignal.timeout(TIMEOUT_MS) },
      );
      const json = (await response.json()) as { secure_url?: unknown };
      if (response.ok && typeof json.secure_url === 'string') {
        return json.secure_url;
      }
      this.logger.warn(
        `Cloudinary a refusé l'image (HTTP ${response.status}).`,
      );
    } catch (error) {
      this.logger.warn(
        `Cloudinary injoignable : ${error instanceof Error ? error.message : 'erreur'}`,
      );
    }
    return dataUrl;
  }
}

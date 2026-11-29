import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ITERATIONS = 310000;
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SENTINEL_TEXT = 'ABIERTO';

/**
 * Lee SURPRISE_PASSWORD del entorno o de un archivo local ignorado, en este orden:
 * .env.local, env.local. El valor nunca se imprime ni se escribe en el repo.
 */
export function loadPassword() {
  if (process.env.SURPRISE_PASSWORD) return process.env.SURPRISE_PASSWORD;

  for (const name of ['.env.local', 'env.local']) {
    const envPath = path.join(ROOT, name);
    if (!existsSync(envPath)) continue;
    for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*(?:export\s+)?SURPRISE_PASSWORD\s*=\s*(.*?)\s*$/);
      if (!match) continue;
      let value = match[1];
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (value) return value;
    }
  }

  throw new Error(
    'Falta SURPRISE_PASSWORD. Copia env.example a .env.local (o env.local) y escribe tu contraseña detrás del signo =. ' +
    'También puedes definirla en la terminal antes de build. El valor nunca se muestra.'
  );
}

/** Cifra con AES-256-GCM. Devuelve ciphertext || tag(16), tal como espera Web Crypto; salt e IV van en el manifest. */
export function seal(plain, password, aad) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = pbkdf2Sync(Buffer.from(password, 'utf8'), salt, ITERATIONS, 32, 'sha256');
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  return {
    blob: Buffer.concat([ciphertext, cipher.getAuthTag()]),
    salt: salt.toString('base64'),
    iv: iv.toString('base64')
  };
}

export function unseal(blob, saltBase64, ivBase64, aad, password) {
  const key = pbkdf2Sync(Buffer.from(password, 'utf8'), Buffer.from(saltBase64, 'base64'), ITERATIONS, 32, 'sha256');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivBase64, 'base64'), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(blob.subarray(blob.length - 16));
  return Buffer.concat([decipher.update(blob.subarray(0, blob.length - 16)), decipher.final()]);
}

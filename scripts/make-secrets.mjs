import { generateKeyPairSync, randomBytes } from 'node:crypto';

// کلید VAPID با منحنی P-256 ساخته می‌شود؛ خروجی را فقط در Supabase Secrets بگذارید.
const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const publicJwk = publicKey.export({ format: 'jwk' });
const privateJwk = privateKey.export({ format: 'jwk' });
const point = Buffer.concat([
  Buffer.from([4]),
  Buffer.from(publicJwk.x, 'base64url'),
  Buffer.from(publicJwk.y, 'base64url')
]);
console.log(`MANDEGARI_VAPID_PUBLIC_KEY=${point.toString('base64url')}`);
console.log(`MANDEGARI_VAPID_PRIVATE_KEY=${privateJwk.d}`);
console.log(`MANDEGARI_TOKEN_SECRET=${randomBytes(48).toString('base64url')}`);
console.log(`MANDEGARI_CRON_SECRET=${randomBytes(48).toString('base64url')}`);

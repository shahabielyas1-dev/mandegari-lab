import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';

const rl = createInterface({ input: process.stdin, output: process.stdout });
rl.question('رمز مشترک آزمایشگاه را وارد کنید: ', password => {
  rl.close();
  if (!password || password.length < 8) {
    console.error('رمز دست‌کم باید ۸ نویسه باشد.');
    process.exit(1);
  }
  const iterations = 210000;
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
  const b64url = value => value.toString('base64url');
  console.log(`MANDEGARI_PASSWORD_HASH=pbkdf2$${iterations}$${b64url(salt)}$${b64url(hash)}`);
});

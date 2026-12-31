// Operator-only. Verify Gmail without sending a message. Stage only when explicitly requested.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { spawnSync } from 'node:child_process';
import { createTransport } from 'nodemailer';

async function run() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--stage')) throw Error();
  const { SMTP_URL, MAIL_FROM } = parseEnv(readFileSync(new URL('../.env', import.meta.url), 'utf8'));
  const url = new URL(SMTP_URL);
  const user = decodeURIComponent(url.username);
  const pass = decodeURIComponent(url.password).replaceAll(' ', '');
  if (
    url.protocol !== 'smtps:' || url.hostname !== 'smtp.gmail.com' || url.port !== '465' ||
    !['', '/'].includes(url.pathname) || url.search || url.hash ||
    !/^[a-z0-9._+-]+@gmail\.com$/i.test(user) || user.toLowerCase() !== MAIL_FROM?.toLowerCase() ||
    !/^[a-z]{16}$/i.test(pass)
  ) throw Error();
  const transport = createTransport({
    host: url.hostname, port: 465, secure: true, auth: { user, pass },
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    connectionTimeout: 12000, socketTimeout: 18000, greetingTimeout: 10000,
  });
  try {
    await transport.verify();
  } finally {
    transport.close();
  }
  console.log('Gmail accepted the login. No email was sent.');
  if (!args.length) return;
  const fields = {
    GUEST_MAIL: 'enabled', MAIL_FROM: user, SMTP_HOST: url.hostname,
    SMTP_PORT: '465', SMTP_USER: user, SMTP_PASSWORD: pass,
  };
  const input = Object.entries(fields).map(([k, v]) => 'COUNTERSHOT_' + k + '=' + v + '\n').join('');
  const result = spawnSync('fly', ['secrets', 'import', '-a', 'countershot', '--stage'], {
    input, stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true, timeout: 45000,
  });
  if (result.status !== 0) {
    console.error('Check Fly staging status before trying again.');
    process.exitCode = 1;
    return;
  }
  console.log('Staged mail settings on countershot. Apply them with the approved workspace release.');
}

run().catch(() => {
  console.error('Check SMTP_URL, MAIL_FROM and the Gmail app password. No Fly changes made.');
  process.exitCode = 1;
});

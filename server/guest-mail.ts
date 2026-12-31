import { createTransport } from 'nodemailer';
import { mailbox, type GuestMailer } from './guest-access.js';

// Explicit opt-in only. SMTP over TLS, no URL parsing or remote message content.
export function guestMail(env: NodeJS.ProcessEnv): GuestMailer | undefined {
  if (env.COUNTERSHOT_GUEST_MAIL !== 'enabled') return;
  const host = env.COUNTERSHOT_SMTP_HOST,
    user = env.COUNTERSHOT_SMTP_USER,
    pass = env.COUNTERSHOT_SMTP_PASSWORD;
  if (!host || !user || !pass || !/^[A-Za-z0-9.-]+$/.test(host))
    throw Error('Missing guest mail configuration.');
  const from = mailbox(env.COUNTERSHOT_MAIL_FROM);
  const port = env.COUNTERSHOT_SMTP_PORT ?? '465';
  if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535)
    throw Error('Invalid guest mail port.');
  const transport = createTransport({
    host,
    port: Number(port),
    secure: true,
    auth: { user, pass },
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return async ({ to, subject, text }) => {
    const result = await transport.sendMail({
      from: { name: 'Countershot', address: from },
      to: { name: '', address: mailbox(to) },
      subject,
      text,
    });
    if (!result.accepted.length) throw Error('Delivery refused.');
  };
}

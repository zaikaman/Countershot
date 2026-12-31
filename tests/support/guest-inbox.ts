import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { createServer, getCACertificates, setDefaultCACertificates, type TLSSocket } from 'node:tls';
import { guestMail } from '../../server/guest-mail.js';

// A loopback recipient for the actual implicit-TLS mailer. No relay or disk
// mailbox. The temporary certificate is trusted only in this test process.
export async function guestInbox() {
  const identity = JSON.parse(execFileSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', `
    $ErrorActionPreference = 'Stop'
    $rsa = [Security.Cryptography.RSA]::Create(2048)
    $request = [Security.Cryptography.X509Certificates.CertificateRequest]::new(
      'CN=127.0.0.1', $rsa, [Security.Cryptography.HashAlgorithmName]::SHA256,
      [Security.Cryptography.RSASignaturePadding]::Pkcs1)
    $san = [Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
    $san.AddIpAddress([Net.IPAddress]::Loopback)
    $request.CertificateExtensions.Add($san.Build())
    $cert = $request.CreateSelfSigned([DateTimeOffset]::UtcNow.AddMinutes(-1), [DateTimeOffset]::UtcNow.AddMinutes(30))
    @{cert=$cert.ExportCertificatePem(); key=$rsa.ExportPkcs8PrivateKeyPem()} | ConvertTo-Json -Compress
  `], { encoding: 'utf8', windowsHide: true, timeout: 15000 })) as { cert: string; key: string };
  const password = randomUUID();
  const expected = Buffer.from('\0local\0' + password).toString('base64');
  const messages: string[] = [];
  const sockets = new Set<TLSSocket>();
  let rejectNext = false;
  const server = createServer({ ...identity, minVersion: 'TLSv1.2' }, socket => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    socket.on('error', () => socket.destroy());
    socket.setTimeout(15000, () => socket.destroy());
    let authenticated = false, recipient = false;
    let lines: string[] | undefined;
    const send = (line: string) => socket.write(line + '\r\n');
    send('220 localhost ESMTP');
    const reader = createInterface({ input: socket, crlfDelay: Infinity });
    reader.on('error', () => socket.destroy());
    reader.on('line', line => {
      if (lines) {
        if (line !== '.') {
          lines.push(line);
          return;
        }
        if (rejectNext) {
          rejectNext = false;
          send('550 Delivery refused');
        } else {
          const message = lines.join('\r\n');
          const raw = message.slice(message.indexOf('\r\n\r\n') + 4);
          const text = /Content-Transfer-Encoding: base64/i.test(message)
            ? Buffer.from(raw, 'base64').toString()
            : /Content-Transfer-Encoding: quoted-printable/i.test(message)
              ? Buffer.from(raw.replace(/=\r\n/g, '').replace(/=([A-F0-9]{2})/gi, (_, hex: string) =>
                  String.fromCharCode(parseInt(hex, 16))), 'latin1').toString()
              : raw;
          messages.push(text.replaceAll('\r\n', '\n'));
          send('250 Accepted locally');
        }
        recipient = false;
        lines = undefined;
      } else if (line.startsWith('EHLO ')) send('250-localhost\r\n250 AUTH PLAIN');
      else if (line === 'AUTH PLAIN ' + expected) {
        authenticated = true;
        send('235 Accepted');
      } else if (authenticated && line === 'MAIL FROM:<team@example.test>') send('250 Sender ok');
      else if (authenticated && line === 'RCPT TO:<guest@example.test>') {
        recipient = true;
        send('250 Recipient ok');
      } else if (recipient && line === 'DATA') {
        lines = [];
        send('354 Start mail');
      } else if (line === 'QUIT') socket.end('221 Goodbye\r\n');
      else send('550 Test recipient only');
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('Missing test address');
  const original = getCACertificates();
  const mail = guestMail({
    COUNTERSHOT_GUEST_MAIL: 'enabled',
    COUNTERSHOT_SMTP_HOST: '127.0.0.1',
    COUNTERSHOT_SMTP_PORT: String(address.port),
    COUNTERSHOT_SMTP_USER: 'local',
    COUNTERSHOT_SMTP_PASSWORD: password,
    COUNTERSHOT_MAIL_FROM: 'team@example.test',
  })!;
  setDefaultCACertificates([identity.cert]);
  return {
    mail,
    messages,
    refuseNext() { rejectNext = true; },
    async stop() {
      setDefaultCACertificates(original);
      for (const socket of sockets) socket.destroy();
      await new Promise<void>(resolve => server.close(() => resolve()));
    },
  };
}

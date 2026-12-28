/**
 * Makes the key pair that signs the tool list sent to client sites.
 *
 *   node scripts/site-sync-key.mjs            # say what would happen
 *   node scripts/site-sync-key.mjs --apply    # make a pair and store it
 *
 * --apply stores the private key as the Worker secret
 * PORTAL_SITE_SYNC_PRIVATE_KEY (through `wrangler secret put`, never printed
 * and never written to disk) and prints the public key. The public key is not
 * a secret: it goes in each client site's settings as FTD_SYNC_PUBLIC_KEY.
 *
 * Running it again replaces the pair. Until every client site has the new
 * public key, sends to that site are refused. A site accepts two keys
 * separated by a comma, so add the new one beside the old one first, then
 * remove the old one once every site answers.
 */
import { execFileSync } from 'node:child_process';

const SECRET = 'PORTAL_SITE_SYNC_PRIVATE_KEY';

if (!process.argv.includes('--apply')) {
  console.log(`Would make a new Ed25519 key pair, store the private key as the
Worker secret ${SECRET}, and print the public key for client sites.
Re-run with --apply. It replaces any pair already in use.`);
  process.exit(0);
}

const pair = await crypto.subtle.generateKey('Ed25519', true, [
  'sign',
  'verify',
]);
const privateKey = Buffer.from(
  await crypto.subtle.exportKey('pkcs8', pair.privateKey),
).toString('base64');
const publicKey = Buffer.from(
  await crypto.subtle.exportKey('raw', pair.publicKey),
).toString('base64url');

try {
  execFileSync('npx', ['wrangler', 'secret', 'put', SECRET], {
    input: privateKey,
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
  });
} catch (error) {
  const detail = `${error.stderr ?? ''}${error.stdout ?? ''}`.trim();
  console.error(
    `Could not store ${SECRET}. Nothing was changed.${detail ? `\n${detail.split('\n').pop()}` : ''}`,
  );
  process.exit(1);
}

console.log(`${SECRET} is stored on the Worker.

Public key for client sites (FTD_SYNC_PUBLIC_KEY):
${publicKey}`);

// Reads a secret stored by credential-store.ps1 (Windows Credential Manager) without ever passing it in argv.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const CREDENTIAL_SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'credential-store.ps1');

export function readSecret(target) {
  let out;
  try {
    out = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', CREDENTIAL_SCRIPT, '-Action', 'read', '-Target', target], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    const detail = (e.stderr || e.message || '').toString().trim();
    throw new Error(`Secret "${target}" illisible dans le Credential Manager. Le stocker : CREDENTIAL_IN='<secret>' powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${CREDENTIAL_SCRIPT}" -Action store -Target ${target}. ${detail}`);
  }
  const secret = out.trim();
  if (!secret) throw new Error(`Secret "${target}" vide dans le Credential Manager.`);
  return secret;
}

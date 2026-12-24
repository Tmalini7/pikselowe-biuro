// Finds the installed Claude Code and checks its login. Credentials are never read.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import type { Health } from '../shared/contract';
import type { AuthStatus } from './setup';

const run = promisify(execFile);

const SETUP_URL = 'https://code.claude.com/docs/en/setup';
const AUTH_URL = 'https://code.claude.com/docs/en/authentication';

export function findClaude(env: Record<string, string | undefined> = process.env, home = homedir()): string {
  if (env.OFFICE_CLAUDE_PATH) return env.OFFICE_CLAUDE_PATH;
  const fallback = join(home, '.local', 'bin', 'claude.exe');
  const dirs = [dirname(fallback), ...(env.PATH ?? env.Path ?? '').split(delimiter)].filter(Boolean);
  for (const dir of dirs) {
    if (existsSync(join(dir, 'claude.exe'))) return join(dir, 'claude.exe');
    // an npm install puts only claude.cmd in PATH; the program itself sits next to it
    const packaged = join(dir, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
    if (existsSync(join(dir, 'claude.cmd')) && existsSync(packaged)) return packaged;
  }
  return fallback;
}

/**
 * Environment for the Claude Code process: the user's own, including any API key, so that their
 * authentication works unchanged. Only the markers of a parent Claude Code session are removed.
 */
export function claudeEnv(source = process.env): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...source };
  for (const key of Object.keys(env)) {
    if (/^(CLAUDECODE|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_JOB_DIR|CLAUDE_CODE_(SESSION_ID|SESSION_ATTENDED|CHILD_SESSION|CHILD_NOTES_DIR|MESSAGING_SOCKET|MESSAGING_TOKEN|ENTRYPOINT|EXECPATH|HOST_SHORT_TEMP_DIRS))$/i.test(key)) {
      delete env[key];
    }
  }
  env.CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS = '1';
  return env;
}

const options = (cwd: string) => ({ env: claudeEnv(), cwd, timeout: 20_000, windowsHide: true });

/** Parsed `claude auth status`. It exits with code 1 when nothing is configured. */
async function status(claudePath: string, cwd: string): Promise<Record<string, unknown> | undefined> {
  try {
    const output = await run(claudePath, ['auth', 'status'], options(cwd)).catch((error: { stdout?: string }) => error);
    return JSON.parse(String(output.stdout));
  } catch {
    return undefined;
  }
}

/** Only the fields that say how usage is billed; account details are dropped here. */
export async function authStatus(claudePath: string, cwd: string): Promise<AuthStatus | undefined> {
  const value = await status(claudePath, cwd);
  const field = (name: string) => (typeof value?.[name] === 'string' ? (value[name] as string).slice(0, 40) : undefined);
  return value && { authMethod: field('authMethod'), apiProvider: field('apiProvider'), apiKeySource: field('apiKeySource') };
}

export async function checkHealth(claudePath: string, cwd: string): Promise<Health> {
  let claudeVersion: string;
  try {
    claudeVersion = (await run(claudePath, ['--version'], options(cwd))).stdout.trim().split(' ')[0];
  } catch {
    const message = 'Nie znaleziono Claude Code. Zainstaluj go z oficjalnej strony i uruchom aplikację ponownie.';
    return { ok: false, message, helpUrl: SETUP_URL };
  }
  const loggedIn = (await status(claudePath, cwd))?.loggedIn === true;
  if (loggedIn) return { ok: true, claudeVersion, loggedIn };
  const message = 'Claude Code nie ma ustawionego uwierzytelniania. Skonfiguruj je sam, poza aplikacją, według oficjalnej instrukcji (np. klucz API w zmiennej ANTHROPIC_API_KEY), a potem uruchom aplikację ponownie.';
  return { ok: false, claudeVersion, loggedIn, message, helpUrl: AUTH_URL };
}

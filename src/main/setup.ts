// Which folder the agents work in, and the user's consent to use their Claude Code configuration.
// Credentials are never read or stored: only the names of variables and settings are looked at.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { SetupState } from '../shared/contract';

/** `claude auth status`, only the fields that say how usage is billed */
export interface AuthStatus {
  authMethod?: string;
  apiProvider?: string;
  apiKeySource?: string;
}

interface Config {
  repo?: unknown;
  confirmedPaid?: unknown;
  confirmedOwnConfig?: unknown;
}

export interface SetupOptions {
  /** config.json in the application data folder */
  file: string;
  env: Record<string, string | undefined>;
  home: string;
  claudeHome: string;
  /** machine-wide settings of Claude Code */
  managedSettings: string;
  authStatus: (repo: string) => Promise<AuthStatus | undefined>;
}

const KEY_VARIABLES = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_PROFILE', 'ANTHROPIC_FEDERATION_RULE_ID'];
const PROVIDER_SWITCHES = ['BEDROCK', 'VERTEX', 'FOUNDRY', 'ANTHROPIC_AWS', 'MANTLE'].map((name) => `CLAUDE_CODE_USE_${name}`);
/** sign-ins that are not billed per use by themselves */
const NOT_METERED = ['claude.ai', 'oauth_token', 'none'];

export function hasAgents(repo: string): boolean {
  try {
    return readdirSync(join(repo, '.claude', 'agents')).some((file) => file.endsWith('.md'));
  } catch {
    return false;
  }
}

function paidVariables(env: Record<string, unknown>): string[] {
  const set = (name: string) => typeof env[name] === 'string' && env[name] !== '';
  return [...KEY_VARIABLES.filter(set), ...PROVIDER_SWITCHES.filter((name) => set(name) && !/^(0|false|no|off)$/i.test(String(env[name])))];
}

export class Setup {
  constructor(private options: SetupOptions) {}

  repo(): string | undefined {
    const { env, home } = this.options;
    if (env.OFFICE_REPO) return env.OFFICE_REPO;
    const saved = this.read().repo;
    if (typeof saved === 'string') return existsSync(saved) ? saved : undefined;
    // the folder used by version 0.1.0, which had no way to choose one
    const previous = join(home, 'agents', 'agenci-starter');
    return existsSync(previous) ? previous : undefined;
  }

  setRepo(repo: string): void {
    this.write({ repo });
  }

  /** Names of everything that would make conversations billed per use. */
  async paidMethods(repo: string): Promise<string[]> {
    const { env, claudeHome, managedSettings } = this.options;
    const found = new Set(paidVariables(env));
    const files = [
      join(claudeHome, 'settings.json'),
      join(repo, '.claude', 'settings.json'),
      join(repo, '.claude', 'settings.local.json'),
      managedSettings,
    ];
    for (const file of files) {
      try {
        const settings = JSON.parse(readFileSync(file, 'utf8'));
        if (settings.apiKeyHelper) found.add('apiKeyHelper');
        for (const name of paidVariables(settings.env ?? {})) found.add(name);
      } catch {
        // no such file
      }
    }
    const status = await this.options.authStatus(repo);
    // also covers ways this list does not know yet, such as a key saved by a Console login
    if (found.size === 0 && status) {
      if (status.apiKeySource && status.apiKeySource !== 'none') found.add(status.apiKeySource);
      else if (status.apiProvider && status.apiProvider !== 'firstParty') found.add(status.apiProvider);
      else if (status.authMethod && !NOT_METERED.includes(status.authMethod)) found.add(status.authMethod);
    }
    return [...found];
  }

  async state(): Promise<SetupState> {
    const folder = this.repo();
    const folderLocked = !!this.options.env.OFFICE_REPO;
    if (!folder || !existsSync(folder)) return { step: 'folder', folderLocked, paid: [] };
    if (!hasAgents(folder)) return { step: 'agents', folder, folderLocked, paid: [] };
    const paid = await this.paidMethods(folder);
    const config = this.read();
    const accepted = Array.isArray(config.confirmedPaid) ? config.confirmedPaid : [];
    const confirmed = paid.length ? paid.every((name) => accepted.includes(name)) : config.confirmedOwnConfig === true;
    return { step: confirmed ? 'ready' : 'consent', folder, folderLocked, paid };
  }

  /** Stores the decision for exactly what was on the screen. */
  confirm(shown: string[]): void {
    this.write(shown.length ? { confirmedPaid: shown } : { confirmedOwnConfig: true });
  }

  revoke(): void {
    this.write({ confirmedPaid: undefined, confirmedOwnConfig: undefined });
  }

  /** Throws unless Claude Code may be started for a conversation. */
  async authorize(): Promise<void> {
    const { step, paid } = await this.state();
    if (step === 'ready') return;
    if (step !== 'consent') throw new Error('Najpierw wybierz folder z agentami.');
    throw new Error(
      paid.length
        ? 'Wykryto płatne użycie. Potwierdź je w Ustawieniach, zanim wyślesz wiadomość.'
        : 'Potwierdź w Ustawieniach użycie swojej konfiguracji Claude Code.',
    );
  }

  private read(): Config {
    try {
      const value = JSON.parse(readFileSync(this.options.file, 'utf8'));
      return value && typeof value === 'object' ? value : {};
    } catch {
      return {};
    }
  }

  private write(change: Config): void {
    const { file } = this.options;
    if (existsSync(file)) {
      try {
        JSON.parse(readFileSync(file, 'utf8'));
      } catch {
        renameSync(file, `${file}.uszkodzony-${Date.now()}`); // edited by hand and broken: keep it
      }
    }
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ ...this.read(), ...change }, null, 2), 'utf8');
  }
}

// What the user should know about a permission prompt but Claude Code does not pass on:
// when an "ask" rule matches, it replaces the reason given by the spending guard hook.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { claudeDir } from './history';

/** Same tools as the matcher of the hook in .claude/settings.json. */
const GUARDED = /^(Bash|PowerShell|mcp__.*)$/;
const CHECK_FAILED = 'Nie udało się sprawdzić, czy to działanie może kosztować.';

export function matchingAskRules(repo: string, toolName: string, input: Record<string, unknown>, userDir = claudeDir()): string[] {
  const files = [
    join(repo, '.claude', 'settings.json'),
    join(repo, '.claude', 'settings.local.json'),
    join(userDir, 'settings.json'),
  ];
  const rules = files.flatMap((file) => {
    try {
      const ask = JSON.parse(readFileSync(file, 'utf8')).permissions?.ask;
      return Array.isArray(ask) ? ask.filter((rule): rule is string => typeof rule === 'string') : [];
    } catch {
      return [];
    }
  });
  // each part of "cd x && npx vercel" is checked on its own
  const parts = String(input.command ?? '').split(/&&|\|\||[;|&\n]/).map((part) => part.trim());
  return [...new Set(rules)].filter((rule) => {
    const match = /^([^(]+)(?:\((.*)\))?$/.exec(rule);
    if (!match || match[1] !== toolName) return false;
    const pattern = match[2];
    if (pattern === undefined || pattern === '*') return true;
    const prefix = /^(.*?)(?::\*| \*)$/.exec(pattern)?.[1];
    return parts.some((part) => (prefix === undefined ? part === pattern : part === prefix || part.startsWith(`${prefix} `)));
  });
}

function isConfigured(repo: string): boolean {
  try {
    const settings = JSON.parse(readFileSync(join(repo, '.claude', 'settings.json'), 'utf8'));
    return JSON.stringify(settings.hooks?.PreToolUse ?? '').includes('money-guard.mjs');
  } catch {
    return false;
  }
}

/** Asks the project's spending guard about this exact call. The hook only reads, so running it again is safe. */
export function spendingWarning(
  repo: string,
  toolName: string,
  input: Record<string, unknown>,
  env: Record<string, string | undefined>,
): Promise<string | undefined> {
  const hook = join(repo, '.claude', 'hooks', 'money-guard.mjs');
  // only a hook that Claude Code itself runs for this folder is run here
  if (!GUARDED.test(toolName) || !existsSync(hook) || !isConfigured(repo)) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const child = execFile('node', [hook], { cwd: repo, env, timeout: 10_000, windowsHide: true }, (error, stdout) => {
      if (error) return resolve(CHECK_FAILED);
      try {
        resolve(stdout.trim() ? JSON.parse(stdout).hookSpecificOutput?.permissionDecisionReason : undefined);
      } catch {
        resolve(CHECK_FAILED);
      }
    });
    child.stdin?.on('error', () => {});
    child.stdin?.end(JSON.stringify({ tool_name: toolName, tool_input: input, cwd: repo }));
  });
}

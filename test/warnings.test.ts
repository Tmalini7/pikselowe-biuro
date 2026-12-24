import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { matchingAskRules, spendingWarning } from '../src/main/warnings';
import { fixtureRepo } from './helpers';

function setup() {
  const { repo, claude } = fixtureRepo();
  writeFileSync(
    join(repo, '.claude', 'settings.json'),
    JSON.stringify({ permissions: { ask: ['Bash(vercel:*)', 'Bash(npx vercel:*)', 'Bash(git push:*)'] }, hooks: { PreToolUse: ['money-guard.mjs'] } }),
  );
  return { repo, claude };
}

describe('why a command needs consent', () => {
  it('names the ask rule that hides the warning of the hook', () => {
    const { repo, claude } = setup();
    const rules = (command: string, tool = 'Bash') => matchingAskRules(repo, tool, { command }, claude);
    expect(rules('npx vercel --version')).toEqual(['Bash(npx vercel:*)']);
    expect(rules('cd site && vercel')).toEqual(['Bash(vercel:*)']);
    expect(rules('git push')).toEqual(['Bash(git push:*)']);
    expect(rules('git pushx')).toEqual([]);
    expect(rules('echo vercel')).toEqual([]);
    expect(rules('vercel', 'PowerShell')).toEqual([]);
  });

  it('takes the warning from the spending guard for that exact call', async () => {
    const { repo } = setup();
    mkdirSync(join(repo, '.claude', 'hooks'));
    writeFileSync(
      join(repo, '.claude', 'hooks', 'money-guard.mjs'),
      `import { readFileSync } from 'node:fs';
       const { tool_input } = JSON.parse(readFileSync(0, 'utf8'));
       if (tool_input.command.includes('vercel'))
         process.stdout.write(JSON.stringify({ hookSpecificOutput: { permissionDecisionReason: 'MOŻLIWY WYDATEK' } }));`,
    );
    expect(await spendingWarning(repo, 'Bash', { command: 'npx vercel' }, process.env)).toBe('MOŻLIWY WYDATEK');
    expect(await spendingWarning(repo, 'Bash', { command: 'ls' }, process.env)).toBeUndefined();
    expect(await spendingWarning(repo, 'Write', { command: 'vercel' }, process.env)).toBeUndefined();
  });

  it('does not run a script the folder has not set up as a hook', async () => {
    const { repo } = fixtureRepo();
    mkdirSync(join(repo, '.claude', 'hooks'));
    writeFileSync(join(repo, '.claude', 'hooks', 'money-guard.mjs'), 'process.exit(1)');
    expect(await spendingWarning(repo, 'Bash', { command: 'ls' }, process.env)).toBeUndefined();
  });

  it('says so when the check itself fails', async () => {
    const { repo } = setup();
    mkdirSync(join(repo, '.claude', 'hooks'));
    writeFileSync(join(repo, '.claude', 'hooks', 'money-guard.mjs'), 'process.exit(1)');
    expect(await spendingWarning(repo, 'Bash', { command: 'ls' }, process.env)).toContain('Nie udało się sprawdzić');
  });
});

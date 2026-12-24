import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { listAgents } from '../src/main/agents';
import { findClaude } from '../src/main/claude';
import { Engine } from '../src/main/engine';
import { type AuthStatus, Setup } from '../src/main/setup';
import { createStarterAgents } from '../src/main/starter';
import { Store } from '../src/main/store';

const FAKE_KEY = 'sk-ant-FAKE-test-value';

function make(env: Record<string, string> = {}, status: AuthStatus = { authMethod: 'claude.ai', apiProvider: 'firstParty' }) {
  const root = mkdtempSync(join(tmpdir(), 'office-setup-'));
  const repo = join(root, 'work');
  const file = join(root, 'data', 'config.json');
  mkdirSync(repo);
  const setup = new Setup({
    file,
    env,
    home: join(root, 'home'),
    claudeHome: join(root, 'claude'),
    managedSettings: join(root, 'managed.json'),
    authStatus: async () => status,
  });
  return { root, repo, file, setup };
}

describe('folder', () => {
  it('asks for a folder on a fresh computer, then for agents, then for consent', async () => {
    const { repo, setup } = make();
    expect((await setup.state()).step).toBe('folder');
    setup.setRepo(repo);
    expect(await setup.state()).toMatchObject({ step: 'agents', folder: repo });
    createStarterAgents(repo);
    expect((await setup.state()).step).toBe('consent');
  });

  it('keeps using the folder of the previous version without asking', () => {
    const { root, setup } = make();
    const previous = join(root, 'home', 'agents', 'agenci-starter');
    mkdirSync(previous, { recursive: true });
    expect(setup.repo()).toBe(previous);
  });

  it('prefers OFFICE_REPO, then config.json, and keeps other entries of the file', () => {
    const { repo, file, setup } = make();
    mkdirSync(join(file, '..'));
    writeFileSync(file, JSON.stringify({ repo, own: 1 }));
    expect(setup.repo()).toBe(repo);
    setup.confirm([]);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ repo, own: 1, confirmedOwnConfig: true });
    expect(make({ OFFICE_REPO: 'X:\\forced' }).setup.repo()).toBe('X:\\forced');
  });
});

describe('starter team', () => {
  it('creates 13 agents and never overwrites', () => {
    const { repo } = make();
    mkdirSync(join(repo, '.claude', 'agents'), { recursive: true });
    writeFileSync(join(repo, '.claude', 'agents', 'researcher.md'), 'mine');
    expect(createStarterAgents(repo)).toBe(12);
    expect(createStarterAgents(repo)).toBe(0);
    expect(readdirSync(join(repo, '.claude', 'agents'))).toHaveLength(13);
    expect(readFileSync(join(repo, '.claude', 'agents', 'researcher.md'), 'utf8')).toBe('mine');
    expect(listAgents(repo).find((a) => a.id === 'game-dev')).toMatchObject({ role: 'Tworzy gry i prototypy.' });
  });

  it('works with any names and number of agents', () => {
    const { repo } = make();
    mkdirSync(join(repo, '.claude', 'agents'), { recursive: true });
    writeFileSync(join(repo, '.claude', 'agents', 'ogrodnik.md'), '---\ndescription: Kwiaty\n---\n');
    expect(listAgents(repo)).toMatchObject([{ id: 'ogrodnik', displayName: 'ogrodnik' }]);
  });
});

describe('consent before pay-per-use', () => {
  it('does not start the engine with a detected key until the user confirms', async () => {
    const { root, repo, file, setup } = make({ ANTHROPIC_API_KEY: FAKE_KEY });
    setup.setRepo(repo);
    createStarterAgents(repo);
    const query = vi.fn(() => {
      const empty = (async function* () {})();
      return Object.assign(empty, { interrupt: async () => {}, close: () => {} }) as never;
    });
    const engine = new Engine({
      repo,
      claudePath: 'claude',
      claudeDir: join(root, 'claude'),
      env: {},
      store: new Store(join(root, 'office.json')),
      query,
      emit: () => {},
      canAsk: () => true,
      authorize: () => setup.authorize(),
    });
    const send = () => engine.send({ chatId: null, projectId: '_general', agentId: 'researcher', text: 'hej' });

    expect(await setup.state()).toMatchObject({ step: 'consent', paid: ['ANTHROPIC_API_KEY'] });
    await expect(send()).rejects.toThrow('płatne');
    // a consent given for the own configuration does not cover a key
    setup.confirm([]);
    await expect(send()).rejects.toThrow('płatne');
    expect(query).not.toHaveBeenCalled();

    setup.confirm(['ANTHROPIC_API_KEY']);
    await send();
    expect(query).toHaveBeenCalledOnce();
    expect(readFileSync(file, 'utf8')).not.toContain(FAKE_KEY);

    setup.revoke();
    await expect(setup.authorize()).rejects.toThrow();
  });

  it('finds the other paid ways by name only, and asks again when one appears', async () => {
    const { repo, setup } = make({ CLAUDE_CODE_USE_BEDROCK: '1', CLAUDE_CODE_USE_VERTEX: '0' });
    expect(await setup.paidMethods(repo)).toEqual(['CLAUDE_CODE_USE_BEDROCK']);
    mkdirSync(join(repo, '.claude'));
    writeFileSync(join(repo, '.claude', 'settings.json'), JSON.stringify({ apiKeyHelper: 'x.cmd', env: { ANTHROPIC_AUTH_TOKEN: 't' } }));
    expect(await setup.paidMethods(repo)).toEqual(['CLAUDE_CODE_USE_BEDROCK', 'apiKeyHelper', 'ANTHROPIC_AUTH_TOKEN']);
  });

  it.each([
    [{ authMethod: 'api_key', apiKeySource: '/login managed key' }, ['/login managed key']],
    [{ authMethod: 'third_party', apiProvider: 'foundry' }, ['foundry']],
    [{ authMethod: 'something_new' }, ['something_new']],
    [{ authMethod: 'claude.ai', apiProvider: 'firstParty' }, []],
    [{ authMethod: 'none' }, []],
  ])('reads %j from claude auth status', async (status, expected) => {
    const { repo, setup } = make({}, status);
    expect(await setup.paidMethods(repo)).toEqual(expected);
  });
});

describe('finding Claude Code', () => {
  it('looks through PATH, including an npm install', () => {
    const { root } = make();
    const npm = join(root, 'npm');
    const bin = join(npm, 'node_modules', '@anthropic-ai', 'claude-code', 'bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(npm, 'claude.cmd'), '');
    writeFileSync(join(bin, 'claude.exe'), '');
    const env = { PATH: ['', join(root, 'nothing'), npm].join(delimiter) };
    expect(findClaude(env, join(root, 'home'))).toBe(join(bin, 'claude.exe'));
    writeFileSync(join(npm, 'claude.exe'), '');
    expect(findClaude(env, join(root, 'home'))).toBe(join(npm, 'claude.exe'));
  });
});

import { mkdirSync, renameSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { claudeEnv } from '../src/main/claude';
import { Engine, type QueryFn } from '../src/main/engine';
import { transcriptDir } from '../src/main/history';
import { handlers } from '../src/main/ipc';
import { Store } from '../src/main/store';
import type { OfficeEvent } from '../src/shared/contract';
import { fixtureRepo } from './helpers';

/** Answers every message with a result and "idle", like Claude Code in streaming mode. */
const echo: QueryFn = ({ prompt }) => {
  const stream = (async function* () {
    for await (const message of prompt) {
      yield { type: 'assistant', uuid: 'a', parent_tool_use_id: null, message: { id: 'm', content: [{ type: 'text', text: `echo ${message.message.content}` }] } };
      yield { type: 'result', subtype: 'success', is_error: false };
      yield { type: 'system', subtype: 'session_state_changed', state: 'idle' };
    }
  })();
  return Object.assign(stream, { interrupt: async () => {}, close: () => {} }) as never;
};

/** A turn that is still running, as it is while Claude Code asks for permission. */
const busy: QueryFn = () => {
  // eslint-disable-next-line require-yield
  const stream = (async function* () {
    await new Promise(() => {});
  })();
  return Object.assign(stream, { interrupt: async () => {}, close: () => {} }) as never;
};

const claudeDirOf = (engine: Engine) => (engine as unknown as { config: { claudeDir: string } }).config.claudeDir;

function setup(query: QueryFn = echo) {
  const { root, repo, claude } = fixtureRepo();
  const events: OfficeEvent[] = [];
  const options: Parameters<QueryFn>[0]['options'][] = [];
  let finished: () => void;
  const turnEnd = new Promise<void>((resolve) => (finished = resolve));
  const engine = new Engine({
    repo,
    claudeDir: claude,
    claudePath: 'claude',
    env: {},
    store: new Store(join(root, 'data.json')),
    query: (args) => (options.push(args.options), query(args)),
    emit: (e) => {
      events.push(e);
      if (e.type === 'turnEnd') finished();
    },
    canAsk: () => true,
    authorize: async () => {},
  });
  return { engine, events, options, turnEnd, repo, claude };
}

describe('Engine', () => {
  it('does not lose a message sent while the process is closing', async () => {
    const { engine, events, options } = setup();
    const { chatId } = await engine.send({ chatId: null, projectId: '_general', agentId: 'researcher', text: 'raz' });
    const run = (engine as unknown as { runs: Map<string, { inbox: { close(): void } }> }).runs.get(chatId)!;
    run.inbox.close();
    const second = engine.send({ chatId, projectId: '_general', agentId: 'researcher', text: 'dwa' });
    // the fake does not write a transcript, so write what Claude Code would have written
    writeFileSync(join(transcriptDir(options[0].cwd!, claudeDirOf(engine)), `${chatId}.jsonl`), '{}');
    utimesSync(join(transcriptDir(options[0].cwd!, claudeDirOf(engine)), `${chatId}.jsonl`), 0, 0);
    await second;
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(options).toHaveLength(2);
    expect(events.some((e) => e.type === 'item' && e.item.kind === 'agent' && e.item.text === 'echo dwa')).toBe(true);
  });

  it('runs a turn with project settings loaded and no permission bypass', async () => {
    const { engine, events, options, turnEnd } = setup();
    const { chatId } = await engine.send({ chatId: null, projectId: '_general', agentId: 'researcher', text: 'hej' });
    await turnEnd;
    expect(options[0]).toMatchObject({ agent: 'researcher', sessionId: chatId, permissionMode: 'default', settingSources: ['user', 'project', 'local'] });
    expect(options[0].allowDangerouslySkipPermissions).toBeUndefined();
    expect(engine.loadChat(chatId).map((i) => i.kind)).toEqual(['user', 'agent']);
    expect(events.at(-2)).toEqual({ type: 'turnEnd', chatId, error: undefined });
  });

  it('gives a reloaded window the open prompts and agent states, until they are closed', async () => {
    const { engine, events } = setup();
    void engine.broker.ask({ chatId: 'c', agentId: 'researcher', toolName: 'Bash', input: { command: 'x' }, summary: 's' });
    expect(engine.listPending()).toEqual([events[0]]);
    engine.broker.denyAll();
    expect(engine.listPending()).toEqual([]);

    const running = setup();
    await running.engine.send({ chatId: null, projectId: '_general', agentId: 'researcher', text: 'hej' });
    expect(running.engine.listPending()).toMatchObject([{ type: 'status', agentId: 'researcher', status: 'thinking' }]);
    await running.turnEnd;
    expect(running.engine.listPending()).toEqual([]);
  });

  it('reports a failed result once, although the SDK throws it again', async () => {
    const failing: QueryFn = () => {
      const stream = (async function* () {
        yield { type: 'result', uuid: 'r', subtype: 'success', is_error: true, result: 'API Error: brak sieci' };
        throw new Error('Claude Code returned an error result: API Error: brak sieci');
      })();
      return Object.assign(stream, { interrupt: async () => {}, close: () => {} }) as never;
    };
    const { engine, events, turnEnd } = setup(failing);
    await engine.send({ chatId: null, projectId: '_general', agentId: 'researcher', text: 'hej' });
    await turnEnd;
    expect(events.filter((e) => e.type === 'item' && e.item.kind === 'notice')).toHaveLength(1);
    expect(events.find((e) => e.type === 'turnEnd')).toMatchObject({ error: 'API Error: brak sieci' });
  });

  it('puts the matched ask rule and the spending warning into the prompt', async () => {
    const { engine, events, options, repo } = setup(busy);
    writeFileSync(join(repo, '.claude', 'settings.json'), JSON.stringify({ permissions: { ask: ['Bash(npx vercel:*)'] }, hooks: { PreToolUse: ['money-guard.mjs'] } }));
    mkdirSync(join(repo, '.claude', 'hooks'));
    writeFileSync(join(repo, '.claude', 'hooks', 'money-guard.mjs'), 'process.stdout.write(JSON.stringify({hookSpecificOutput:{permissionDecisionReason:"MOŻLIWY WYDATEK"}}))');
    await engine.send({ chatId: null, projectId: '_general', agentId: 'researcher', text: 'hej' });
    const signal = new AbortController().signal;
    const answer = options[0].canUseTool!('Bash', { command: 'npx vercel' }, { signal, toolUseID: 't', requestId: 'r' });
    await vi.waitFor(() => expect(events.some((e) => e.type === 'permission')).toBe(true), { timeout: 10_000 });
    const prompt = events.find((e) => e.type === 'permission') as Extract<OfficeEvent, { type: 'permission' }>;
    expect(prompt.request.summary).toContain('MOŻLIWY WYDATEK');
    expect(prompt.request.summary).toContain('Bash(npx vercel:*)');
    engine.broker.answerPermission(prompt.request.id, false);
    expect((await answer)?.behavior).toBe('deny');
  });

  it('refuses to send to a chat used elsewhere', async () => {
    const { engine, options, repo, claude } = setup();
    const id = '11111111-1111-4111-8111-111111111111';
    writeFileSync(join(transcriptDir(repo, claude), `${id}.jsonl`), JSON.stringify({ type: 'user', message: { content: 'x' } }));
    expect(engine.listChats('_general')).toMatchObject([{ id, busyElsewhere: true }]);
    await expect(engine.send({ chatId: id, projectId: '_general', agentId: 'researcher', text: 'hej' })).rejects.toThrow('innym programie');
    expect(options).toEqual([]);
  });

  it('keeps chats of a removed project reachable in the general list', async () => {
    const { engine, options, turnEnd, repo, claude } = setup();
    const project = engine.createProject('Stary', '');
    const { chatId } = await engine.send({ chatId: null, projectId: project.id, agentId: 'researcher', text: 'raz' });
    await turnEnd;
    const file = join(transcriptDir(repo, claude), `${chatId}.jsonl`);
    writeFileSync(file, JSON.stringify({ type: 'user', message: { content: 'raz' } }));
    utimesSync(file, 0, 0);
    expect(engine.listChats(project.id)).toHaveLength(1);
    renameSync(project.path, `${project.path}-nowy`);
    expect(engine.listChats('_general')).toMatchObject([{ id: chatId, agentId: 'researcher' }]);
    await engine.send({ chatId, projectId: '_general', agentId: 'researcher', text: 'dwa' });
    expect(options).toHaveLength(2);
  });

  it('validates data coming from the window', async () => {
    const api = (() => { const { engine } = setup(); return handlers(() => engine); })();
    expect(() => api.loadChat('../../secret')).toThrow();
    await expect(api.send({ chatId: null, projectId: '../x', agentId: 'researcher', text: 'a' })).rejects.toThrow();
    await expect(api.send({ chatId: null, projectId: '_general', agentId: '--dangerously-skip-permissions', text: 'a' })).rejects.toThrow();
    expect(() => api.send(null)).toThrow();
  });

  it('passes authentication through unchanged but drops parent session markers', () => {
    const env = claudeEnv({ ANTHROPIC_API_KEY: 'x', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 's', CLAUDE_CONFIG_DIR: 'd', PATH: 'p' });
    expect(env).toEqual({ ANTHROPIC_API_KEY: 'x', CLAUDE_CONFIG_DIR: 'd', PATH: 'p', CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: '1' });
  });
});

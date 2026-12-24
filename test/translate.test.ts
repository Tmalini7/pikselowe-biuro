import { describe, expect, it } from 'vitest';
import { Translator } from '../src/main/translate';

const make = () => new Translator('chat', 'orchestrator', () => 1);
const feed = (t: Translator, message: unknown) => t.translate(message as never);
const delta = (t: Translator, text: string) =>
  feed(t, { type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } } });
const agentCall = {
  type: 'assistant',
  uuid: 'u1',
  parent_tool_use_id: null,
  message: { id: 'm1', content: [{ type: 'tool_use', id: 'tool1', name: 'Agent', input: { subagent_type: 'researcher', description: 'Sprawdź' } }] },
};
const toolResult = (extra: object = {}) => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', tool_use_id: 'tool1' }] },
  ...extra,
});
const statuses = (events: ReturnType<Translator['translate']>) =>
  events.flatMap((e) => (e.type === 'status' ? [`${e.agentId}:${e.status}`] : []));

describe('Translator', () => {
  it('streams text into one item and replaces it with the final message', () => {
    const t = make();
    feed(t, { type: 'stream_event', parent_tool_use_id: null, event: { type: 'message_start', message: { id: 'm1' } } });
    expect(delta(t, 'Cze').map((e) => e.type)).toEqual(['item', 'delta']);
    expect(delta(t, 'ść').map((e) => e.type)).toEqual(['delta']);
    const final = feed(t, { type: 'assistant', uuid: 'u', parent_tool_use_id: null, message: { id: 'm1', content: [{ type: 'text', text: 'Cześć' }] } });
    expect(final).toEqual([{ type: 'item', chatId: 'chat', item: { kind: 'agent', id: 'm1:0', agentId: 'orchestrator', text: 'Cześć', at: 1 } }]);
  });

  it('turns a subagent call into a handoff and ends it with the tool result', () => {
    const t = make();
    const events = feed(t, agentCall);
    expect(events.find((e) => e.type === 'handoff')).toMatchObject({ fromAgentId: 'orchestrator', toAgentId: 'researcher', summary: 'Sprawdź' });
    expect(statuses(events)).toContain('researcher:working');
    expect(statuses(feed(t, toolResult()))).toEqual(['researcher:done']);
  });

  it('keeps a background subagent working until its notification', () => {
    const t = make();
    feed(t, agentCall);
    feed(t, { type: 'system', subtype: 'task_started', task_id: 'task1', tool_use_id: 'tool1', subagent_type: 'researcher', is_backgrounded: true });
    expect(statuses(feed(t, toolResult({ tool_use_result: { status: 'async_launched' } })))).toEqual([]);
    expect(t.hasBackgroundWork).toBe(true);
    expect(t.agentForTask('task1')).toBe('researcher');

    const inside = feed(t, { type: 'assistant', uuid: 'u2', parent_tool_use_id: 'tool1', message: { id: 'm2', content: [{ type: 'tool_use', id: 'tool2', name: 'Read', input: { file_path: 'a.md' } }] } });
    expect(statuses(inside)).toEqual(['researcher:working']);

    expect(statuses(feed(t, { type: 'system', subtype: 'task_notification', task_id: 'task1', status: 'completed' }))).toEqual(['researcher:done']);
    expect(t.hasBackgroundWork).toBe(false);
  });

  it('marks unfinished work as failed when the chat ends', () => {
    const t = make();
    feed(t, agentCall);
    const events = t.finish();
    expect(events.find((e) => e.type === 'item')).toMatchObject({ item: { state: 'error' } });
    expect(statuses(events)).toEqual(['researcher:error']);
  });

  it('shows retries and a used-up limit as one updated notice', () => {
    const t = make();
    const retry = (attempt: number, extra: object = {}) =>
      feed(t, { type: 'system', subtype: 'api_retry', uuid: `r${attempt}`, attempt, max_retries: 10, ...extra });
    const first = retry(1);
    const second = retry(2);
    expect(first).toMatchObject([{ type: 'item', item: { kind: 'notice', id: 'retry:r1', text: expect.stringContaining('próba 1 z 10') } }]);
    expect(second).toMatchObject([{ item: { id: 'retry:r1', text: expect.stringContaining('próba 2 z 10') } }]);
    expect(retry(3, { usage_limit: { resets_at: 1_800_000_000 } })).toMatchObject([{ item: { text: expect.stringMatching(/^Wyczerpany limit planu Claude\. Odnowi się: /) } }]);
  });

  it('ignores unknown messages', () => {
    expect(feed(make(), { type: 'something_new' })).toEqual([]);
  });
});

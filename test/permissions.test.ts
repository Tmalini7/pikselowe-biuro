import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_ANSWER_MS, PermissionBroker } from '../src/main/permissions';
import type { OfficeEvent } from '../src/shared/contract';

function setup(canAsk = true) {
  const events: OfficeEvent[] = [];
  const broker = new PermissionBroker((e) => events.push(e), () => canAsk, 1000);
  const ask = (toolName = 'Bash', input: Record<string, unknown> = { command: 'echo '.repeat(2000) }, signal?: AbortSignal) =>
    broker.ask({ chatId: 'c', agentId: 'orchestrator', toolName, input, summary: toolName, signal });
  const requestId = () => {
    const event = events.find((e) => e.type === 'permission' || e.type === 'question');
    return (event as { request: { id: string } }).request.id;
  };
  return { broker, events, ask, requestId };
}

describe('default deny', () => {
  afterEach(() => vi.useRealTimers());

  it('shows the whole input and allows only on an explicit yes', async () => {
    const { broker, events, ask, requestId } = setup();
    const result = ask();
    expect((events[0] as Extract<OfficeEvent, { type: 'permission' }>).request.detail.length).toBeGreaterThan(10_000);
    broker.answerPermission(requestId(), true);
    expect((await result).behavior).toBe('allow');
    expect(broker.openCount).toBe(0);
  });

  it.each([false, 'true', 1, undefined])('denies for answer %j', async (answer) => {
    const { broker, ask, requestId } = setup();
    const result = ask();
    broker.answerPermission(requestId(), answer as boolean);
    expect((await result).behavior).toBe('deny');
  });

  it('denies with no window, on timeout, abort and closing', async () => {
    expect((await setup(false).ask()).behavior).toBe('deny');

    vi.useFakeTimers();
    const slow = setup().ask();
    vi.advanceTimersByTime(1001);
    expect((await slow).behavior).toBe('deny');

    const controller = new AbortController();
    const aborted = setup().ask('Bash', {}, controller.signal);
    controller.abort();
    expect((await aborted).behavior).toBe('deny');

    const closing = setup();
    const pending = closing.ask();
    closing.broker.denyAll();
    expect((await pending).behavior).toBe('deny');
  });

  it('passes question answers back, and denies a dismissed question', async () => {
    const input = { questions: [{ question: 'Kolor?', header: 'K', options: [{ label: 'A', description: '' }] }] };
    const one = setup();
    const answered = one.ask('AskUserQuestion', input);
    one.broker.answerPermission(one.requestId(), true); // wrong kind of answer is ignored
    expect(one.broker.openCount).toBe(1);
    one.broker.answerQuestion(one.requestId(), { 'Kolor?': 'A' });
    expect(await answered).toEqual({ behavior: 'allow', updatedInput: { ...input, answers: { 'Kolor?': 'A' } } });

    const two = setup();
    const dismissed = two.ask('AskUserQuestion', input);
    two.broker.answerQuestion(two.requestId(), {});
    expect((await dismissed).behavior).toBe('deny');
  });
});

describe('no answer for 10 minutes', () => {
  afterEach(() => vi.useRealTimers());

  it('denies with its own message, different from a clicked refusal', async () => {
    vi.useFakeTimers();
    const events: OfficeEvent[] = [];
    const broker = new PermissionBroker((e) => events.push(e), () => true);
    const ask = () => broker.ask({ chatId: 'c', agentId: 'a', toolName: 'Bash', input: {}, summary: 's' });

    const ignored = ask();
    vi.advanceTimersByTime(NO_ANSWER_MS - 1);
    expect(broker.openCount).toBe(1);
    vi.advanceTimersByTime(1);
    expect(await ignored).toEqual({ behavior: 'deny', message: 'Minęło 10 minut bez odpowiedzi' });
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'item', item: expect.objectContaining({ kind: 'notice', text: 'Minęło 10 minut bez odpowiedzi, więc odmówiono.' }) }),
    );

    const refused = ask();
    broker.answerPermission((events.at(-1) as Extract<OfficeEvent, { type: 'permission' }>).request.id, false);
    expect(await refused).toEqual({ behavior: 'deny', message: 'Użytkownik nie wyraził zgody.' });
  });
});

import { randomUUID } from 'node:crypto';
import type { PermissionResult } from '@anthropic-ai/claude-agent-sdk';
import type { OfficeEvent, QuestionRequest } from '../shared/contract';

export const NO_ANSWER_MS = 10 * 60_000;
const DENY = 'Użytkownik nie wyraził zgody.';
export const TIMED_OUT = 'Minęło 10 minut bez odpowiedzi';

interface Pending {
  chatId: string;
  kind: 'permission' | 'question';
  input: Record<string, unknown>;
  settle: (result: PermissionResult) => void;
  /** what the window was shown, kept so a reloaded window can show it again */
  event?: OfficeEvent;
}

export interface Ask {
  chatId: string;
  agentId: string;
  toolName: string;
  input: Record<string, unknown>;
  summary: string;
  signal?: AbortSignal;
}

/** Holds open permission prompts. Every path except an explicit "yes" ends in a denial. */
export class PermissionBroker {
  private pending = new Map<string, Pending>();

  constructor(
    private emit: (event: OfficeEvent) => void,
    private canAsk: () => boolean,
    private timeoutMs = NO_ANSWER_MS,
  ) {}

  get openCount(): number {
    return this.pending.size;
  }

  openRequests(): OfficeEvent[] {
    return [...this.pending.values()].flatMap((entry) => (entry.event ? [entry.event] : []));
  }

  hasPending(chatId: string): boolean {
    return [...this.pending.values()].some((entry) => entry.chatId === chatId);
  }

  ask({ chatId, agentId, toolName, input, summary, signal }: Ask): Promise<PermissionResult> {
    if (signal?.aborted || !this.canAsk()) return Promise.resolve({ behavior: 'deny', message: DENY });
    const id = randomUUID();
    const questions = toolName === 'AskUserQuestion' ? readQuestions(input) : undefined;

    return new Promise((resolve) => {
      const onAbort = () => this.deny(id);
      const timer = setTimeout(() => {
        // told both to the agent and to the user, so it does not look like a "no" they clicked
        const text = `${TIMED_OUT}, więc odmówiono.`;
        this.emit({ type: 'item', chatId, item: { kind: 'notice', id: `timeout-${id}`, text, at: Date.now() } });
        this.pending.get(id)?.settle({ behavior: 'deny', message: TIMED_OUT });
      }, this.timeoutMs);
      this.pending.set(id, {
        chatId,
        kind: questions ? 'question' : 'permission',
        input,
        settle: (result) => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          this.pending.delete(id);
          this.emit({ type: 'requestClosed', requestId: id });
          resolve(result);
        },
      });
      signal?.addEventListener('abort', onAbort, { once: true });
      const event: OfficeEvent = questions
        ? { type: 'question', request: { id, chatId, agentId, questions } }
        : { type: 'permission', request: { id, chatId, agentId, toolName, summary, detail: JSON.stringify(input, null, 2) } };
      this.pending.get(id)!.event = event;
      this.emit(event);
    });
  }

  answerPermission(id: string, allow: boolean, reason?: string): void {
    const entry = this.pending.get(id);
    if (!entry || entry.kind !== 'permission') return;
    if (allow === true) entry.settle({ behavior: 'allow', updatedInput: entry.input });
    else entry.settle({ behavior: 'deny', message: reason?.trim() || DENY });
  }

  answerQuestion(id: string, answers: Record<string, string>): void {
    const entry = this.pending.get(id);
    if (!entry || entry.kind !== 'question') return;
    if (Object.keys(answers).length === 0) this.deny(id);
    else entry.settle({ behavior: 'allow', updatedInput: { ...entry.input, answers } });
  }

  deny(id: string): void {
    this.pending.get(id)?.settle({ behavior: 'deny', message: DENY });
  }

  denyAll(chatId?: string): void {
    for (const [id, entry] of this.pending) {
      if (!chatId || entry.chatId === chatId) this.deny(id);
    }
  }
}

function readQuestions(input: Record<string, unknown>): QuestionRequest['questions'] | undefined {
  if (!Array.isArray(input.questions)) return undefined;
  return input.questions.map((q) => ({
    question: String(q?.question ?? ''),
    header: String(q?.header ?? ''),
    multiSelect: q?.multiSelect === true,
    options: (Array.isArray(q?.options) ? q.options : []).map((o: { label?: unknown; description?: unknown }) => ({
      label: String(o?.label ?? ''),
      description: String(o?.description ?? ''),
    })),
  }));
}

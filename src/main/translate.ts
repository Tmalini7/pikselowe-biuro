// Turns Claude Agent SDK messages of one chat into OfficeEvents.
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import type { ChatItem, OfficeEvent } from '../shared/contract';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type ToolItem = Extract<ChatItem, { kind: 'tool' }>;

interface Delegation {
  agentId: string;
  taskId?: string;
  background: boolean;
  done: boolean;
}

export function toolLabel(name: string, input: unknown): string {
  const data = (input ?? {}) as Json;
  const detail = [data.description, data.command, data.file_path, data.pattern, data.query, data.url, data.skill].find(
    (value) => typeof value === 'string' && value,
  );
  return detail ? `${name}: ${String(detail).replace(/\s+/g, ' ').slice(0, 120)}` : name;
}

export class Translator {
  /** keyed by the id of the Agent tool call */
  private delegations = new Map<string, Delegation>();
  private tools = new Map<string, ToolItem>();
  private streamMessageId = '';
  private retryId?: string;
  /** streamed text blocks not yet confirmed by a complete message, per API message id */
  private streamed = new Map<string, string[]>();
  private backgroundTasks = new Set<string>();

  constructor(
    private chatId: string,
    private agentId: string,
    private now: () => number = Date.now,
  ) {}

  /** true while a background subagent or command is still running */
  get hasBackgroundWork(): boolean {
    return this.backgroundTasks.size > 0 || [...this.delegations.values()].some((d) => d.background && !d.done);
  }

  /** Agent that owns a subagent task id, as passed to canUseTool. */
  agentForTask(taskId: string | undefined): string {
    if (!taskId) return this.agentId;
    return [...this.delegations.values()].find((d) => d.taskId === taskId)?.agentId ?? this.agentId;
  }

  translate(message: SDKMessage): OfficeEvent[] {
    const msg = message as Json;
    switch (msg.type) {
      case 'stream_event':
        return this.stream(msg);
      case 'assistant':
        return this.assistant(msg);
      case 'user':
        return this.toolResults(msg);
      case 'system':
        return this.system(msg);
      case 'result':
        return msg.is_error || msg.subtype !== 'success' ? [this.notice(msg.uuid, `Błąd: ${resultError(msg)}`)] : [];
      case 'rate_limit_event':
        return msg.rate_limit_info?.status === 'rejected' ? [this.notice(msg.uuid, 'Wyczerpany limit użycia Claude.')] : [];
      default:
        return [];
    }
  }

  /** Closes everything still marked as running, after a stop or a crash. */
  finish(): OfficeEvent[] {
    const events: OfficeEvent[] = [];
    for (const item of this.tools.values()) {
      if (item.state === 'running') events.push(this.item({ ...item, state: 'error' }));
    }
    for (const [id] of this.delegations) events.push(...this.endDelegation(id, false));
    this.tools.clear();
    this.backgroundTasks.clear();
    return events;
  }

  private stream(msg: Json): OfficeEvent[] {
    if (msg.parent_tool_use_id) return [];
    const event = msg.event;
    if (event?.type === 'message_start') this.streamMessageId = event.message?.id ?? '';
    if (event?.type !== 'content_block_delta' || event.delta?.type !== 'text_delta') return [];
    const itemId = `${this.streamMessageId}:${event.index}`;
    const queue = this.streamed.get(this.streamMessageId) ?? [];
    const events: OfficeEvent[] = [];
    if (!queue.includes(itemId)) {
      queue.push(itemId);
      this.streamed.set(this.streamMessageId, queue);
      events.push(this.item({ kind: 'agent', id: itemId, agentId: this.agentId, text: '', at: this.now() }));
    }
    events.push({ type: 'delta', chatId: this.chatId, itemId, agentId: this.agentId, text: event.delta.text });
    return events;
  }

  private assistant(msg: Json): OfficeEvent[] {
    this.retryId = undefined;
    const events: OfficeEvent[] = [];
    const parent: string | null = msg.parent_tool_use_id;
    const agentId = parent ? (this.delegations.get(parent)?.agentId ?? this.agentId) : this.agentId;
    const content: Json[] = Array.isArray(msg.message?.content) ? msg.message.content : [];
    content.forEach((block, n) => {
      if (block.type === 'text' && !parent && block.text) {
        const id = this.streamed.get(msg.message.id)?.shift() ?? `${msg.uuid}:${n}`;
        events.push(this.item({ kind: 'agent', id, agentId, text: block.text, at: this.now() }));
      } else if (block.type === 'tool_use') {
        const label = toolLabel(block.name, block.input);
        const item: ToolItem = { kind: 'tool', id: block.id, agentId, label, state: 'running', at: this.now() };
        this.tools.set(block.id, item);
        events.push(this.item(item), this.status(agentId, 'working', label));
        const target = block.input?.subagent_type;
        if ((block.name === 'Agent' || block.name === 'Task') && typeof target === 'string') {
          const summary = String(block.input.description ?? block.input.prompt ?? '').slice(0, 200);
          this.delegations.set(block.id, { agentId: target, background: false, done: false });
          events.push(
            { type: 'handoff', chatId: this.chatId, fromAgentId: agentId, toAgentId: target, summary },
            this.status(target, 'working', summary),
          );
        }
      }
    });
    return events;
  }

  private toolResults(msg: Json): OfficeEvent[] {
    const content: Json[] = Array.isArray(msg.message?.content) ? msg.message.content : [];
    return content.flatMap((block) => {
      if (block.type !== 'tool_result') return [];
      const events: OfficeEvent[] = [];
      const item = this.tools.get(block.tool_use_id);
      if (item) {
        this.tools.delete(block.tool_use_id);
        events.push(this.item({ ...item, state: block.is_error ? 'error' : 'ok' }));
      }
      const delegation = this.delegations.get(block.tool_use_id);
      // A background launch also returns a result at once; that one must not end the handoff.
      const launchedOnly = delegation?.background || msg.tool_use_result?.status === 'async_launched';
      if (delegation && launchedOnly && !block.is_error) delegation.background = true;
      else if (delegation) events.push(...this.endDelegation(block.tool_use_id, !block.is_error));
      return events;
    });
  }

  private system(msg: Json): OfficeEvent[] {
    // one notice, updated with every attempt; without it a lost connection looks like minutes of work
    if (msg.subtype === 'api_retry') return [this.notice(this.retryId ??= `retry:${msg.uuid}`, retryText(msg))];
    if (msg.subtype === 'background_tasks_changed') {
      const tasks: Json[] = Array.isArray(msg.tasks) ? msg.tasks : [];
      this.backgroundTasks = new Set(tasks.filter((t) => !t.ambient).map((t) => t.task_id));
      return [];
    }
    if (msg.subtype === 'task_started' && msg.subagent_type) {
      const delegation = this.delegations.get(msg.tool_use_id);
      if (delegation) {
        delegation.taskId = msg.task_id;
        delegation.background ||= msg.is_backgrounded === true;
      }
      return [];
    }
    if (msg.subtype === 'task_progress') {
      const entry = this.findTask(msg);
      return entry && !entry[1].done ? [this.status(entry[1].agentId, 'working', msg.summary ?? msg.description)] : [];
    }
    if (msg.subtype === 'task_notification') {
      const entry = this.findTask(msg);
      return entry ? this.endDelegation(entry[0], msg.status === 'completed') : [];
    }
    if (msg.subtype === 'permission_denied') {
      return [this.notice(msg.uuid, `Zablokowane przez ustawienia: ${msg.tool_name ?? 'narzędzie'}`)];
    }
    return [];
  }

  private findTask(msg: Json): [string, Delegation] | undefined {
    return [...this.delegations].find(([id, d]) => id === msg.tool_use_id || d.taskId === msg.task_id);
  }

  private endDelegation(toolUseId: string, ok: boolean): OfficeEvent[] {
    const delegation = this.delegations.get(toolUseId);
    if (!delegation || delegation.done) return [];
    delegation.done = true;
    return [this.status(delegation.agentId, ok ? 'done' : 'error')];
  }

  private item(item: ChatItem): OfficeEvent {
    return { type: 'item', chatId: this.chatId, item };
  }

  private notice(id: string, text: string): OfficeEvent {
    return this.item({ kind: 'notice', id, text, at: this.now() });
  }

  private status(agentId: string, status: 'working' | 'done' | 'error', activity?: string): OfficeEvent {
    return { type: 'status', chatId: this.chatId, agentId, status, activity };
  }
}

function retryText(msg: Json): string {
  if (msg.usage_limit) {
    const at = new Date(Number(msg.usage_limit.resets_at) * 1000);
    const time = Number.isNaN(at.getTime()) ? '' : ` Odnowi się: ${at.toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' })}.`;
    return `Wyczerpany limit planu Claude.${time}`;
  }
  return `Brak odpowiedzi od Claude (sieć lub serwer). Ponawiam: próba ${msg.attempt} z ${msg.max_retries}.`;
}

export function resultError(msg: Record<string, unknown>): string {
  const errors = Array.isArray(msg.errors) ? msg.errors.join('; ') : '';
  return errors || (typeof msg.result === 'string' ? msg.result : String(msg.subtype));
}

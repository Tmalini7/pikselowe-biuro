import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Options, PermissionResult, Query, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import type { AgentInfo, ChatInfo, ChatItem, OfficeEvent, ProjectInfo } from '../shared/contract';
import { listAgents } from './agents';
import { isBusyElsewhere, listTranscripts, liveSessions, readTranscript, transcriptDir } from './history';
import { PermissionBroker } from './permissions';
import { createProject, GENERAL, listProjects } from './projects';
import type { Store } from './store';
import { resultError, Translator } from './translate';
import { matchingAskRules, spendingWarning } from './warnings';

export type QueryFn = (args: { prompt: AsyncIterable<SDKUserMessage>; options: Options }) => Query;

export interface EngineConfig {
  repo: string;
  claudePath: string;
  env: Record<string, string | undefined>;
  store: Store;
  query: QueryFn;
  emit: (event: OfficeEvent) => void;
  /** false when nobody can see a permission prompt */
  canAsk: () => boolean;
  /** throws while the user has not consented to starting Claude Code */
  authorize: () => Promise<void>;
  claudeDir?: string;
  /** how long to wait for the "idle" signal after a result */
  idleFallbackMs?: number;
}

/** Messages typed by the user, fed to a running Claude Code process. */
class Inbox implements AsyncIterable<SDKUserMessage> {
  private queue: SDKUserMessage[] = [];
  private wake?: () => void;
  closed = false;

  push(text: string): void {
    this.queue.push({ type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null });
    this.wake?.();
  }

  close(): void {
    this.closed = true;
    this.wake?.();
  }

  async *[Symbol.asyncIterator]() {
    for (;;) {
      const next = this.queue.shift();
      if (next) yield next;
      else if (this.closed) return;
      else await new Promise<void>((resolve) => (this.wake = resolve));
    }
  }
}

interface Run {
  inbox: Inbox;
  translator: Translator;
  query: Query;
  agentId: string;
  stopped: boolean;
  /** user messages that have not produced a result yet */
  unanswered: number;
  idleTimer?: NodeJS.Timeout;
  done: Promise<void>;
}

export class Engine {
  private runs = new Map<string, Run>();
  /** items of chats touched since the app started; their ids match the live events */
  private items = new Map<string, ChatItem[]>();
  /** latest status per chat and agent, for chats that are still running */
  private statuses = new Map<string, Extract<OfficeEvent, { type: 'status' }>>();
  readonly broker: PermissionBroker;

  constructor(private config: EngineConfig) {
    this.broker = new PermissionBroker((event) => this.publish(event), config.canAsk);
  }

  listPending(): OfficeEvent[] {
    return [...this.statuses.values(), ...this.broker.openRequests()];
  }

  listAgents(): AgentInfo[] {
    return listAgents(this.config.repo, this.config.store.data.names);
  }

  renameAgent(agentId: string, displayName: string): void {
    this.requireAgent(agentId);
    const name = displayName.trim();
    if (!name || name.length > 40) throw new Error('Imię musi mieć od 1 do 40 znaków.');
    this.config.store.data.names[agentId] = name;
    this.config.store.save();
  }

  listProjects(): ProjectInfo[] {
    const chats = this.allChats();
    return listProjects(this.config.repo).map((project) => {
      const own = chats.filter((chat) => chat.projectId === project.id);
      return { ...project, chatCount: own.length, updatedAt: Math.max(project.updatedAt, ...own.map((c) => c.updatedAt)) };
    });
  }

  createProject(title: string, idea: string): ProjectInfo {
    const project = createProject(this.config.repo, title, idea);
    this.config.emit({ type: 'projectsChanged' });
    return project;
  }

  projectPath(projectId: string): string {
    return this.requireProject(projectId).path;
  }

  listChats(projectId: string): ChatInfo[] {
    return this.allChats()
      .filter((chat) => chat.projectId === projectId)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  loadChat(chatId: string): ChatItem[] {
    const known = this.items.get(chatId);
    if (known && this.isCurrent(chatId)) return known;
    return readTranscript(this.transcriptPath(chatId))?.transcript.items ?? [];
  }

  async send(input: { chatId: string | null; projectId: string; agentId: string; text: string }): Promise<{ chatId: string }> {
    const { text } = input;
    if (!text.trim()) throw new Error('Pusta wiadomość.');
    await this.config.authorize();
    const chatId = input.chatId ?? randomUUID();
    // A process that is shutting down would silently drop the message, so wait it out.
    for (let old = this.runs.get(chatId); old?.inbox.closed; old = this.runs.get(chatId)) await old.done;
    let run = this.runs.get(chatId);

    if (!run) {
      let { projectId, agentId } = input;
      const resume = input.chatId !== null;
      if (resume) {
        const read = readTranscript(this.transcriptPath(chatId));
        if (!read) throw new Error('Nie znaleziono tej rozmowy.');
        if (this.isBusy(chatId)) throw new Error('Ta rozmowa jest używana w innym programie. Można ją tylko czytać.');
        // A chat keeps the agent and project it was started with.
        const meta = this.config.store.data.chats[chatId];
        agentId = meta?.agentId ?? read.transcript.agentId ?? agentId;
        projectId = this.projectOf(chatId);
        if (!this.isCurrent(chatId)) this.items.set(chatId, [...read.transcript.items]);
      }
      this.requireProject(projectId);
      this.requireAgent(agentId);
      this.config.store.data.chats[chatId] = { ...this.config.store.data.chats[chatId], projectId, agentId };
      this.config.store.save();
      run = this.start(chatId, projectId, agentId, resume);
    }

    clearTimeout(run.idleTimer);
    run.unanswered++;
    this.publish({ type: 'item', chatId, item: { kind: 'user', id: randomUUID(), text, at: Date.now() } });
    this.publish({ type: 'status', chatId, agentId: run.agentId, status: 'thinking' });
    run.inbox.push(text);
    return { chatId };
  }

  async stop(chatId: string): Promise<void> {
    const run = this.runs.get(chatId);
    if (!run) return;
    run.stopped = true;
    this.broker.denyAll(chatId);
    run.inbox.close();
    // Ask politely first so the transcript is complete, then end the process.
    await Promise.race([run.query.interrupt().catch(() => {}), delay(3000)]);
    run.query.close();
    await Promise.race([run.done, delay(3000)]);
  }

  async stopAll(): Promise<void> {
    this.broker.denyAll();
    await Promise.all([...this.runs.keys()].map((chatId) => this.stop(chatId)));
  }

  private start(chatId: string, projectId: string, agentId: string, resume: boolean): Run {
    const inbox = new Inbox();
    const translator = new Translator(chatId, agentId);
    const about =
      projectId === GENERAL
        ? 'Rozmowa odbywa się w aplikacji „Pikselowe biuro” i nie jest przypisana do projektu.'
        : `Rozmowa odbywa się w aplikacji „Pikselowe biuro” i dotyczy projektu w folderze projects/${projectId}/.`;
    const options: Options = {
      cwd: this.config.repo,
      pathToClaudeCodeExecutable: this.config.claudePath,
      env: this.config.env,
      agent: agentId,
      systemPrompt: { type: 'preset', preset: 'claude_code', append: about },
      settingSources: ['user', 'project', 'local'],
      // Explicit, so a user-level default such as "auto" cannot skip the prompts.
      permissionMode: 'default',
      includePartialMessages: true,
      ...(resume ? { resume: chatId } : { sessionId: chatId }),
      canUseTool: async (toolName, input, { signal, agentID, title, description, decisionReason }) => {
        const asking = translator.agentForTask(agentID);
        this.publish({ type: 'status', chatId, agentId: asking, status: 'waiting', activity: toolName });
        const warning = await spendingWarning(this.config.repo, toolName, input, this.config.env);
        const rules = matchingAskRules(this.config.repo, toolName, input, this.config.claudeDir);
        const lines = [
          warning,
          rules.length ? `Reguła z ustawień wymaga zgody: ${rules.join(', ')}` : undefined,
          decisionReason,
          title ?? description ?? toolName,
        ];
        // the chat may have been stopped while the checks were running
        const stopped = this.runs.get(chatId)?.stopped !== false;
        const result: PermissionResult = stopped
          ? { behavior: 'deny', message: 'Rozmowa została zatrzymana.' }
          : await this.broker.ask({
              chatId,
              agentId: asking,
              toolName,
              input,
              summary: [...new Set(lines.filter(Boolean))].join('\n'),
              signal,
            });
        this.publish({ type: 'status', chatId, agentId: asking, status: 'working', activity: toolName });
        return result;
      },
    };
    const run: Run = {
      inbox,
      translator,
      query: this.config.query({ prompt: inbox, options }),
      agentId,
      stopped: false,
      unanswered: 0,
      done: Promise.resolve(),
    };
    this.runs.set(chatId, run);
    run.done = this.consume(chatId, run);
    return run;
  }

  private async consume(chatId: string, run: Run): Promise<void> {
    let error: string | undefined;
    /** the translator has already shown the error of a failed result */
    let shown = false;
    let sawResult = false;
    try {
      for await (const message of run.query) {
        clearTimeout(run.idleTimer);
        for (const event of run.translator.translate(message)) this.publish(event);
        const state = sessionState(message);
        if (message.type === 'result') {
          sawResult = true;
          run.unanswered = Math.max(0, run.unanswered - 1);
          shown = message.subtype !== 'success' || message.is_error;
          error = shown ? resultError(message as unknown as Record<string, unknown>) : undefined;
        }
        // The process stays open while background subagents work; they report back in later turns.
        if (sawResult && run.unanswered === 0 && !run.translator.hasBackgroundWork && !this.broker.hasPending(chatId)) {
          if (state === 'idle') run.inbox.close();
          else if (state !== 'running') {
            run.idleTimer = setTimeout(() => run.inbox.close(), this.config.idleFallbackMs ?? 15_000);
          }
        }
      }
    } catch (cause) {
      // after a failed result the SDK throws the same error once more
      if (!run.stopped && !shown) error = cause instanceof Error ? cause.message : String(cause);
    }
    clearTimeout(run.idleTimer);
    if (!sawResult && !run.stopped) error ??= 'Claude Code zakończył pracę bez odpowiedzi.';
    this.broker.denyAll(chatId);
    for (const event of run.translator.finish()) this.publish(event);
    if (run.stopped) {
      error = undefined;
      this.publish({ type: 'item', chatId, item: { kind: 'notice', id: randomUUID(), text: 'Zatrzymano.', at: Date.now() } });
    } else if (error && !shown) {
      this.publish({ type: 'item', chatId, item: { kind: 'notice', id: randomUUID(), text: `Błąd: ${error}`, at: Date.now() } });
    }
    this.runs.delete(chatId);
    this.remember(chatId);
    this.publish({ type: 'status', chatId, agentId: run.agentId, status: error ? 'error' : run.stopped ? 'idle' : 'done' });
    this.publish({ type: 'turnEnd', chatId, error });
    this.config.emit({ type: 'projectsChanged' });
  }

  /** Stores our own last write time, so it does not look like another program's activity. */
  private remember(chatId: string): void {
    const meta = this.config.store.data.chats[chatId];
    const read = readTranscript(this.transcriptPath(chatId));
    if (!meta || !read) return;
    meta.ownMtime = read.updatedAt;
    this.config.store.save();
  }

  private publish(event: OfficeEvent): void {
    if (event.type === 'item' || event.type === 'delta') {
      const list = this.items.get(event.chatId) ?? [];
      this.items.set(event.chatId, list);
      if (event.type === 'item') {
        const index = list.findIndex((item) => item.id === event.item.id);
        if (index < 0) list.push({ ...event.item });
        else list[index] = { ...event.item };
      } else {
        const item = list.find((entry) => entry.id === event.itemId);
        if (item?.kind === 'agent') item.text += event.text;
      }
    }
    if (event.type === 'status') this.statuses.set(`${event.chatId}/${event.agentId}`, event);
    if (event.type === 'turnEnd') {
      for (const [key, status] of this.statuses) if (status.chatId === event.chatId) this.statuses.delete(key);
    }
    this.config.emit(event);
  }

  private allChats(): ChatInfo[] {
    const files = listTranscripts(transcriptDir(this.config.repo, this.config.claudeDir));
    const live = liveSessions(this.config.claudeDir);
    const ids = new Set(files.map((file) => file.id));
    const projects = listProjects(this.config.repo);
    const agents = this.listAgents().map((agent) => agent.id);
    const fallbackAgent = agents.includes('orchestrator') ? 'orchestrator' : (agents[0] ?? 'orchestrator');
    const chats = files
      // skip empty sessions and ones whose history moved to a newer file
      .filter((f) => f.transcript.title && !(f.transcript.continuedIn && ids.has(f.transcript.continuedIn)))
      .map(({ id, updatedAt, transcript }) => {
        const meta = this.config.store.data.chats[id];
        return {
          id,
          projectId: this.projectOf(id, projects),
          agentId: meta?.agentId ?? transcript.agentId ?? fallbackAgent,
          title: transcript.title,
          updatedAt,
          busyElsewhere: !this.runs.has(id) && isBusyElsewhere(id, updatedAt, live, meta?.ownMtime),
        };
      });
    // A chat just started may not have a transcript yet.
    for (const id of this.runs.keys()) {
      const meta = this.config.store.data.chats[id];
      const first = this.items.get(id)?.find((item) => item.kind === 'user');
      if (!meta || chats.some((chat) => chat.id === id)) continue;
      chats.push({ id, projectId: meta.projectId, agentId: meta.agentId, title: first?.text.slice(0, 70) ?? '', updatedAt: Date.now(), busyElsewhere: false });
    }
    return chats;
  }

  /** false when another program has written to the transcript since we held it in memory */
  private isCurrent(chatId: string): boolean {
    if (!this.items.has(chatId)) return false;
    if (this.runs.has(chatId)) return true;
    const updatedAt = readTranscript(this.transcriptPath(chatId))?.updatedAt;
    return updatedAt === undefined || updatedAt === this.config.store.data.chats[chatId]?.ownMtime;
  }

  private isBusy(chatId: string): boolean {
    const read = readTranscript(this.transcriptPath(chatId));
    const ownMtime = this.config.store.data.chats[chatId]?.ownMtime;
    return !!read && isBusyElsewhere(chatId, read.updatedAt, liveSessions(this.config.claudeDir), ownMtime);
  }

  private transcriptPath(chatId: string): string {
    return join(transcriptDir(this.config.repo, this.config.claudeDir), `${chatId}.jsonl`);
  }

  /** Chats of a removed or renamed project folder move to the general list instead of disappearing. */
  private projectOf(chatId: string, projects = listProjects(this.config.repo)): string {
    const id = this.config.store.data.chats[chatId]?.projectId;
    return projects.find((project) => project.id === id)?.id ?? GENERAL;
  }

  private requireProject(projectId: string): ProjectInfo {
    const project = listProjects(this.config.repo).find((entry) => entry.id === projectId);
    if (!project) throw new Error('Nie ma takiego projektu.');
    return project;
  }

  private requireAgent(agentId: string): void {
    if (!this.listAgents().some((agent) => agent.id === agentId)) throw new Error('Nie ma takiego agenta.');
  }
}

function sessionState(message: SDKMessage): string | undefined {
  return message.type === 'system' && message.subtype === 'session_state_changed' ? message.state : undefined;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms).unref());
}

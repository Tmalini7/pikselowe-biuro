import type {
  AgentInfo, AgentStatus, ChatInfo, ChatItem, Health, OfficeApi, OfficeEvent, PermissionRequest, ProjectInfo, QuestionRequest,
} from '../shared/contract';
import { errorText } from './ui/dom';

export type PendingRequest =
  | { kind: 'permission'; request: PermissionRequest }
  | { kind: 'question'; request: QuestionRequest };

export interface Presence {
  status: AgentStatus;
  activity?: string;
  chatId?: string;
}

export const GENERAL_PROJECT = '_general';
const PROJECT_KEY = 'office.projectId';
const PRIORITY: AgentStatus[] = ['waiting', 'working', 'thinking', 'error', 'done', 'idle'];
const RUNNING: AgentStatus[] = ['waiting', 'working', 'thinking'];

export class Store {
  health: Health | null = null;
  agents: AgentInfo[] = [];
  projects: ProjectInfo[] = [];
  projectId = localStorage.getItem(PROJECT_KEY) ?? GENERAL_PROJECT;
  /** chats of the current project, newest first */
  chats: ChatInfo[] = [];
  chatIndex = new Map<string, ChatInfo>();
  agentId: string | null = null;
  chatId: string | null = null;
  requests: PendingRequest[] = [];
  requestsMinimized = false;
  loading = true;
  fatal: string | null = null;
  chatLoading = false;
  chatError: string | null = null;

  private items = new Map<string, ChatItem[]>();
  private history = new Set<string>();
  private presence = new Map<string, Map<string, Presence>>();
  private running = new Set<string>();
  private drafts = new Map<string, string>();
  private sendErrors = new Map<string, string>();
  private sending = new Set<string>();
  private listeners: (() => void)[] = [];
  private frame = 0;
  onHandoff: (fromAgentId: string, toAgentId: string, summary: string) => void = () => {};
  announce: (text: string) => void = () => {};

  constructor(readonly api: OfficeApi) {
    api.onEvent((event) => this.handle(event));
  }

  subscribe(listener: () => void): void {
    this.listeners.push(listener);
  }

  emit(): void {
    if (this.frame) return;
    // setTimeout, not rAF: events keep applying while the window is hidden
    this.frame = window.setTimeout(() => {
      this.frame = 0;
      this.listeners.forEach((l) => l());
    }, 30);
  }

  async init(): Promise<void> {
    this.loading = true;
    this.fatal = null;
    this.emit();
    try {
      const [health, agents, projects] = await Promise.all([this.api.health(), this.api.listAgents(), this.api.listProjects()]);
      this.health = health;
      this.agents = agents;
      this.projects = projects;
      if (!projects.some((p) => p.id === this.projectId)) this.projectId = GENERAL_PROJECT;
      await this.refreshChats();
      // a reloaded window gets back open prompts and what agents are doing
      (await this.api.listPending()).forEach((event) => this.handle(event));
    } catch (error) {
      this.fatal = errorText(error);
    }
    this.loading = false;
    this.emit();
  }

  async recheckHealth(): Promise<void> {
    try {
      this.health = await this.api.health();
    } catch (error) {
      this.health = { ok: false, message: errorText(error) };
    }
    this.emit();
  }

  async refreshChats(): Promise<void> {
    const projectId = this.projectId;
    const chats = await this.api.listChats(projectId);
    chats.forEach((c) => this.chatIndex.set(c.id, c));
    if (projectId !== this.projectId) return;
    this.chats = [...chats].sort((a, b) => b.updatedAt - a.updatedAt);
    this.emit();
  }

  async refreshProjects(): Promise<void> {
    this.projects = await this.api.listProjects();
    await this.refreshChats();
    this.emit();
  }

  project(id = this.projectId): ProjectInfo | undefined {
    return this.projects.find((p) => p.id === id);
  }

  projectTitle(id = this.projectId): string {
    return this.project(id)?.title ?? (id === GENERAL_PROJECT ? 'Ogólne' : id);
  }

  agent(id: string | null): AgentInfo | undefined {
    return this.agents.find((a) => a.id === id);
  }

  agentName(id: string): string {
    return this.agent(id)?.displayName ?? id;
  }

  async selectProject(projectId: string): Promise<void> {
    if (projectId === this.projectId) return;
    this.projectId = projectId;
    localStorage.setItem(PROJECT_KEY, projectId);
    this.chats = [];
    this.chatId = null;
    this.emit();
    await this.refreshChats().catch((e) => { this.chatError = errorText(e); });
    if (this.agentId) await this.selectAgent(this.agentId);
  }

  async selectAgent(agentId: string): Promise<void> {
    this.agentId = agentId;
    // looking at an agent acknowledges its finished or failed marker
    for (const byAgent of this.presence.values()) {
      const p = byAgent.get(agentId);
      if (p && (p.status === 'done' || p.status === 'error')) byAgent.delete(agentId);
    }
    const own = this.chats.filter((c) => c.agentId === agentId);
    const active = own.find((c) => this.presence.get(c.id)?.has(agentId));
    await this.openChat((active ?? own[0])?.id ?? null);
  }

  closeAgent(): void {
    this.agentId = null;
    this.chatId = null;
    this.emit();
  }

  async openChat(chatId: string | null): Promise<void> {
    this.chatId = chatId;
    const owner = chatId ? this.chatIndex.get(chatId) : undefined;
    if (owner) this.agentId = owner.agentId;
    this.chatError = null;
    this.chatLoading = false;
    // a finished chat is read again, because another program may have continued it
    if (!chatId || (this.running.has(chatId) && this.history.has(chatId))) return this.emit();
    this.chatLoading = !this.items.get(chatId)?.length;
    this.emit();
    try {
      const loaded = await this.api.loadChat(chatId);
      const before = this.items.get(chatId) ?? [];
      if (this.running.has(chatId)) {
        const known = new Set(loaded.map((i) => i.id));
        const said = new Set(loaded.flatMap((i) => (i.kind === 'user' ? [i.text] : [])));
        const live = before.filter((i) => !known.has(i.id) && !(i.id.startsWith('local-') && i.kind === 'user' && said.has(i.text)));
        this.items.set(chatId, [...loaded, ...live]);
      } else if (loaded.length || !before.length) {
        this.items.set(chatId, [...loaded]);
      }
      this.history.add(chatId);
    } catch (error) {
      if (this.chatId === chatId) this.chatError = errorText(error);
    }
    if (this.chatId === chatId) this.chatLoading = false;
    this.emit();
  }

  itemsOf(chatId: string | null): ChatItem[] {
    return chatId ? (this.items.get(chatId) ?? []) : [];
  }

  presenceOf(agentId: string): Presence {
    let best: Presence = { status: 'idle' };
    for (const [chatId, byAgent] of this.presence) {
      const p = byAgent.get(agentId);
      if (p && PRIORITY.indexOf(p.status) < PRIORITY.indexOf(best.status)) best = { ...p, chatId };
    }
    const asking = this.requests.find((r) => r.request.agentId === agentId);
    if (asking) {
      const activity = asking.kind === 'permission' ? asking.request.summary : 'ma pytanie';
      return { status: 'waiting', activity, chatId: asking.request.chatId };
    }
    return best;
  }

  isRunning(chatId: string | null): boolean {
    return !!chatId && this.running.has(chatId);
  }

  private draftKey(): string {
    return this.chatId ?? `new:${this.projectId}:${this.agentId}`;
  }

  get draft(): string { return this.drafts.get(this.draftKey()) ?? ''; }
  set draft(text: string) { this.drafts.set(this.draftKey(), text); }
  get sendError(): string | undefined { return this.sendErrors.get(this.draftKey()); }
  get isSending(): boolean { return this.sending.has(this.draftKey()); }
  get composerKey(): string { return this.draftKey(); }

  async send(): Promise<void> {
    const text = this.draft.trim();
    const agentId = this.agentId;
    if (this.health?.ok === false) return; // Enter must respect the blocked button too
    if (!text || !agentId || this.isSending || this.isRunning(this.chatId)) return;
    const key = this.draftKey();
    const chatId = this.chatId;
    const projectId = this.projectId;
    const before = new Set(this.itemsOf(chatId).map((i) => i.id));
    this.sending.add(key);
    this.sendErrors.delete(key);
    this.emit();
    try {
      const result = await this.api.send({ chatId, projectId, agentId, text });
      this.drafts.delete(key);
      this.afterSend(result.chatId, projectId, agentId, text, before);
      if (!chatId) {
        this.history.add(result.chatId);
        if (this.draftKey() === key) this.chatId = result.chatId;
      }
      void this.refreshChats().catch(() => {});
    } catch (error) {
      this.sendErrors.set(key, errorText(error));
      this.announce('Nie udało się wysłać wiadomości.');
    } finally {
      this.sending.delete(key);
      this.emit();
    }
  }

  private afterSend(chatId: string, projectId: string, agentId: string, text: string, before: Set<string>): void {
    if (!this.chatIndex.has(chatId)) {
      this.chatIndex.set(chatId, { id: chatId, projectId, agentId, title: text.slice(0, 60), updatedAt: Date.now(), busyElsewhere: false });
    }
    const items = this.items.get(chatId) ?? [];
    if (!items.some((i) => !before.has(i.id) && i.kind === 'user' && i.text === text)) {
      const local: ChatItem = { kind: 'user', id: `local-${Date.now()}`, text, at: Date.now() };
      // goes before anything the agent already streamed for this turn
      const firstNew = items.findIndex((i) => !before.has(i.id));
      items.splice(firstNew < 0 ? items.length : firstNew, 0, local);
      this.items.set(chatId, items);
    }
  }

  /** Creates the project and hands the idea to the orchestrator. */
  async startProject(title: string, idea: string): Promise<void> {
    const project = await this.api.createProject(title, idea);
    this.projects = await this.api.listProjects();
    if (!this.projects.some((p) => p.id === project.id)) this.projects.push(project);
    this.agentId = null;
    await this.selectProject(project.id);
    const boss = this.agent('orchestrator') ?? this.agents[0];
    if (!boss) return;
    await this.selectAgent(boss.id);
    // if the engine already started a chat with the idea, keep that one
    if (!this.chatId) {
      this.draft = `Nowy projekt: ${title}\n\n${idea}`;
      await this.send();
    }
  }

  async stop(chatId: string): Promise<void> {
    try {
      await this.api.stop(chatId);
    } catch (error) {
      this.chatError = `Nie udało się zatrzymać: ${errorText(error)}`;
      this.emit();
      throw error;
    }
  }

  async rename(agentId: string, name: string): Promise<void> {
    await this.api.renameAgent(agentId, name);
    const agent = this.agent(agentId);
    if (agent) agent.displayName = name;
    this.emit();
  }

  async answerPermission(id: string, allow: boolean, reason?: string): Promise<void> {
    await this.api.answerPermission(id, allow, reason);
    this.closeRequest(id);
  }

  async answerQuestion(id: string, answers: Record<string, string>): Promise<void> {
    await this.api.answerQuestion(id, answers);
    this.closeRequest(id);
  }

  private closeRequest(id: string): void {
    this.requests = this.requests.filter((r) => r.request.id !== id);
    if (!this.requests.length) this.requestsMinimized = false;
    this.emit();
  }

  private setPresence(chatId: string, agentId: string, presence: Presence | null): void {
    const byAgent = this.presence.get(chatId) ?? new Map<string, Presence>();
    if (!presence || presence.status === 'idle') byAgent.delete(agentId);
    else byAgent.set(agentId, presence);
    this.presence.set(chatId, byAgent);
  }

  private handle(event: OfficeEvent): void {
    switch (event.type) {
      case 'item': {
        const items = this.items.get(event.chatId) ?? [];
        const { item } = event;
        let at = items.findIndex((i) => i.id === item.id);
        if (at < 0 && item.kind === 'user') at = items.findIndex((i) => i.id.startsWith('local-') && i.kind === 'user' && i.text === item.text);
        if (at < 0) items.push(item);
        else items[at] = item;
        this.items.set(event.chatId, items);
        break;
      }
      case 'delta': {
        const items = this.items.get(event.chatId) ?? [];
        const at = items.findIndex((i) => i.id === event.itemId);
        const item = items[at];
        if (item?.kind === 'agent') items[at] = { ...item, text: item.text + event.text };
        else if (!item) items.push({ kind: 'agent', id: event.itemId, agentId: event.agentId, text: event.text, at: Date.now() });
        this.items.set(event.chatId, items);
        break;
      }
      case 'status': {
        const before = this.presenceOf(event.agentId).status;
        this.setPresence(event.chatId, event.agentId, { status: event.status, activity: event.activity });
        if (RUNNING.includes(event.status)) this.running.add(event.chatId);
        if (event.status !== before && (event.status === 'done' || event.status === 'error')) {
          this.announce(`${this.agentName(event.agentId)}: ${event.status === 'done' ? 'skończył' : 'błąd'}.`);
        }
        break;
      }
      case 'handoff':
        this.running.add(event.chatId);
        this.onHandoff(event.fromAgentId, event.toAgentId, event.summary);
        this.announce(`${this.agentName(event.fromAgentId)} przekazuje zadanie: ${this.agentName(event.toAgentId)}. ${event.summary}`);
        break;
      case 'permission':
        if (this.requests.some((r) => r.request.id === event.request.id)) break;
        this.requests.push({ kind: 'permission', request: event.request });
        this.requestsMinimized = false;
        this.announce(`${this.agentName(event.request.agentId)} czeka na Twoją zgodę.`);
        break;
      case 'question':
        if (this.requests.some((r) => r.request.id === event.request.id)) break;
        this.requests.push({ kind: 'question', request: event.request });
        this.requestsMinimized = false;
        this.announce(`${this.agentName(event.request.agentId)} ma pytanie.`);
        break;
      case 'requestClosed':
        this.closeRequest(event.requestId);
        break;
      case 'turnEnd': {
        this.running.delete(event.chatId);
        // a tool still marked as running after the turn ended was cut off
        const cut = this.items.get(event.chatId);
        cut?.forEach((item, i) => {
          if (item.kind === 'tool' && item.state === 'running') cut[i] = { ...item, state: 'error', label: `${item.label} (przerwane)` };
        });
        for (const [agentId, p] of this.presence.get(event.chatId) ?? []) {
          if (RUNNING.includes(p.status)) this.setPresence(event.chatId, agentId, { status: event.error ? 'error' : 'done' });
        }
        this.requests = this.requests.filter((r) => r.request.chatId !== event.chatId);
        if (event.error) {
          const items = this.items.get(event.chatId) ?? [];
          if (!items.some((i) => i.kind === 'notice' && i.text.includes(event.error!))) {
            items.push({ kind: 'notice', id: `local-end-${Date.now()}`, text: `Zakończono z błędem: ${event.error}`, at: Date.now() });
          }
          this.items.set(event.chatId, items);
          const owner = this.chatIndex.get(event.chatId)?.agentId;
          if (owner) this.setPresence(event.chatId, owner, { status: 'error' });
          void this.recheckHealth();
        }
        void this.refreshChats().catch(() => {});
        break;
      }
      case 'projectsChanged':
        void this.refreshProjects().catch(() => {});
        break;
    }
    this.emit();
  }
}

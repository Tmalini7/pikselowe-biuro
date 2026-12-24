// Shared contract between the Electron main process and the renderer.
// The preload script exposes OfficeApi as window.office.

export type AgentStatus = 'idle' | 'thinking' | 'working' | 'waiting' | 'done' | 'error';

export interface AgentInfo {
  id: string; // file name in .claude/agents, e.g. "game-dev"
  displayName: string; // editable by the user
  role: string; // description from the frontmatter
  color?: string;
}

export interface ProjectInfo {
  id: string; // folder name in projects/, or "_general" for chats without a project
  title: string;
  path: string;
  updatedAt: number;
  chatCount: number;
}

export interface ChatInfo {
  id: string; // Claude Code session id
  projectId: string;
  agentId: string;
  title: string;
  updatedAt: number;
  /** true when another program seems to be using this session; it is then read-only */
  busyElsewhere: boolean;
}

export type ChatItem =
  | { kind: 'user'; id: string; text: string; at: number }
  | { kind: 'agent'; id: string; agentId: string; text: string; at: number }
  | { kind: 'tool'; id: string; agentId: string; label: string; state: 'running' | 'ok' | 'error'; at: number }
  | { kind: 'notice'; id: string; text: string; at: number };

export interface PermissionRequest {
  id: string;
  chatId: string;
  agentId: string;
  toolName: string;
  summary: string;
  /** complete, untruncated tool input for the user to inspect */
  detail: string;
}

export interface QuestionRequest {
  id: string;
  chatId: string;
  agentId: string;
  questions: {
    question: string;
    header: string;
    multiSelect: boolean;
    options: { label: string; description: string }[];
  }[];
}

export type OfficeEvent =
  | { type: 'item'; chatId: string; item: ChatItem } // new item, or a replacement when the id exists
  | { type: 'delta'; chatId: string; itemId: string; agentId: string; text: string } // streamed text to append
  | { type: 'status'; chatId: string; agentId: string; status: AgentStatus; activity?: string }
  | { type: 'handoff'; chatId: string; fromAgentId: string; toAgentId: string; summary: string }
  | { type: 'permission'; request: PermissionRequest }
  | { type: 'question'; request: QuestionRequest }
  | { type: 'requestClosed'; requestId: string }
  | { type: 'turnEnd'; chatId: string; error?: string }
  | { type: 'projectsChanged' };

export interface Health {
  ok: boolean;
  claudeVersion?: string;
  loggedIn?: boolean;
  message?: string; // Polish, tells the user what to do
  helpUrl?: string; // official instructions
}

/** What is still needed before agents can be talked to. */
export interface SetupState {
  step: 'folder' | 'agents' | 'consent' | 'ready';
  /** the folder the agents work in */
  folder?: string;
  /** true when the OFFICE_REPO variable decides the folder */
  folderLocked: boolean;
  /** names (never values) of detected configuration that is billed per use */
  paid: string[];
}

export interface OfficeApi {
  setup(): Promise<SetupState>;
  /** opens the system folder dialog; a cancelled dialog changes nothing */
  chooseFolder(): Promise<SetupState>;
  /** adds the starter team to the chosen folder without overwriting anything */
  createStarterAgents(): Promise<SetupState>;
  /** the user accepts what was shown: `paid` as listed in SetupState, empty for "my own configuration" */
  confirmUse(paid: string[]): Promise<SetupState>;
  /** withdraws the consent and stops running conversations */
  revokeUse(): Promise<SetupState>;
  health(): Promise<Health>;
  listAgents(): Promise<AgentInfo[]>;
  renameAgent(agentId: string, displayName: string): Promise<void>;
  listProjects(): Promise<ProjectInfo[]>;
  /** Only creates the folder and saves the idea in its BRIEF.md. It sends nothing to any agent;
   * the renderer passes the idea on with a separate send(). */
  createProject(title: string, idea: string): Promise<ProjectInfo>;
  listChats(projectId: string): Promise<ChatInfo[]>;
  loadChat(chatId: string): Promise<ChatItem[]>;
  /** chatId null starts a new chat; resolves with its id */
  send(input: { chatId: string | null; projectId: string; agentId: string; text: string }): Promise<{ chatId: string }>;
  stop(chatId: string): Promise<void>;
  answerPermission(requestId: string, allow: boolean, reason?: string): Promise<void>;
  /** answers keyed by question text; an empty object `{}` means refusal */
  answerQuestion(requestId: string, answers: Record<string, string>): Promise<void>;
  openProjectFolder(projectId: string): Promise<void>;
  /** What a freshly (re)loaded window has missed: 'permission' and 'question' events still waiting
   * for an answer, and the current 'status' of agents in running chats. Replay them like live ones. */
  listPending(): Promise<OfficeEvent[]>;
  onEvent(listener: (event: OfficeEvent) => void): () => void;
}

declare global {
  interface Window {
    office: OfficeApi;
  }
}

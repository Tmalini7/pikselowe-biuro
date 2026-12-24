// Reads Claude Code transcripts. The format is internal and may change, so every field is
// checked and anything unknown is skipped.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { ChatItem } from '../shared/contract';
import { toolLabel } from './translate';

const FOREIGN_ACTIVITY_MS = 90_000;

export function claudeDir(): string {
  return process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
}

export function transcriptDir(repo: string, base = claudeDir()): string {
  return join(base, 'projects', repo.replace(/[^a-zA-Z0-9]/g, '-'));
}

export interface Transcript {
  items: ChatItem[];
  title: string;
  agentId?: string;
  continuedIn?: string;
}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function parseTranscript(text: string): Transcript {
  const items: ChatItem[] = [];
  const tools = new Map<string, Extract<ChatItem, { kind: 'tool' }>>();
  let agentId: string | undefined;
  let continuedIn: string | undefined;
  let customTitle: string | undefined;
  let aiTitle: string | undefined;

  text.split('\n').forEach((line, index) => {
    let row: Json;
    try {
      row = JSON.parse(line);
    } catch {
      return; // empty, truncated or damaged line
    }
    if (!row || typeof row !== 'object') return;
    if (row.type === 'agent-setting' && typeof row.agentSetting === 'string') agentId = row.agentSetting;
    if (row.type === 'continued-in' && typeof row.continuedInSessionId === 'string') continuedIn = row.continuedInSessionId;
    if (row.type === 'custom-title' && typeof row.customTitle === 'string') customTitle = row.customTitle;
    if (row.type === 'ai-title' && typeof row.aiTitle === 'string') aiTitle = row.aiTitle;
    if ((row.type !== 'user' && row.type !== 'assistant') || row.isSidechain) return;

    const content = row.message?.content;
    const blocks: Json[] = typeof content === 'string' ? [{ type: 'text', text: content }] : Array.isArray(content) ? content : [];
    const id = typeof row.uuid === 'string' ? row.uuid : `line-${index}`;
    const at = Date.parse(row.timestamp) || 0;

    blocks.forEach((block, n) => {
      if (!block || typeof block !== 'object') return;
      if (block.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
        if (row.type === 'assistant') {
          items.push({ kind: 'agent', id: `${id}:${n}`, agentId: agentId ?? 'orchestrator', text: block.text, at });
        } else if (isHumanText(row, block.text)) {
          // long pastes are wrapped in a tag that the user never saw
          const typed = block.text.replace(/<\/?pasted_content[^>]*>/g, '').trim();
          items.push({ kind: 'user', id: `${id}:${n}`, text: typed, at });
        }
      } else if (block.type === 'tool_use' && typeof block.id === 'string' && typeof block.name === 'string') {
        const item: Extract<ChatItem, { kind: 'tool' }> = {
          kind: 'tool',
          id: block.id,
          agentId: agentId ?? 'orchestrator',
          label: toolLabel(block.name, block.input),
          state: 'ok',
          at,
        };
        tools.set(block.id, item);
        items.push(item);
      } else if (block.type === 'tool_result' && block.is_error) {
        const tool = tools.get(block.tool_use_id);
        if (tool) tool.state = 'error';
      }
    });
  });

  const first = items.find((item) => item.kind === 'user');
  const title = customTitle ?? first?.text.replace(/\s+/g, ' ').trim().slice(0, 70) ?? aiTitle ?? '';
  return { items, title, agentId, continuedIn };
}

/** Filters out command output, task notifications and messages from other agents. */
function isHumanText(row: Json, text: string): boolean {
  if (row.isMeta || (row.origin && row.origin.kind !== 'human')) return false;
  return !/^\s*(<[a-z-]+>|\[Request interrupted)/.test(text);
}

export interface TranscriptFile {
  id: string;
  updatedAt: number;
  transcript: Transcript;
}

const cache = new Map<string, { mtime: number; size: number; transcript: Transcript }>();

export function readTranscript(path: string): { updatedAt: number; transcript: Transcript } | undefined {
  try {
    const { mtimeMs, size } = statSync(path);
    let entry = cache.get(path);
    if (!entry || entry.mtime !== mtimeMs || entry.size !== size) {
      entry = { mtime: mtimeMs, size, transcript: parseTranscript(readFileSync(path, 'utf8')) };
      cache.set(path, entry);
    }
    return { updatedAt: mtimeMs, transcript: entry.transcript };
  } catch {
    return undefined;
  }
}

export function listTranscripts(dir: string): TranscriptFile[] {
  let files: string[];
  try {
    files = readdirSync(dir).filter((file) => /^[0-9a-f-]{36}\.jsonl$/i.test(file));
  } catch {
    return [];
  }
  return files.flatMap((file) => {
    const read = readTranscript(join(dir, file));
    return read ? [{ id: file.slice(0, -6), ...read }] : [];
  });
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Session ids registered by running Claude Code processes. */
export function liveSessions(base = claudeDir()): Set<string> {
  const ids = new Set<string>();
  const dir = join(base, 'sessions');
  try {
    for (const file of readdirSync(dir).filter((name) => name.endsWith('.json'))) {
      try {
        const entry = JSON.parse(readFileSync(join(dir, file), 'utf8'));
        if (typeof entry.sessionId === 'string' && isAlive(Number(entry.pid))) ids.add(entry.sessionId);
      } catch {
        // half-written entry
      }
    }
  } catch {
    // no registry in this Claude Code version
  }
  return ids;
}

export function isBusyElsewhere(chatId: string, updatedAt: number, live: Set<string>, ownMtime = 0, now = Date.now()): boolean {
  return live.has(chatId) || (now - updatedAt < FOREIGN_ACTIVITY_MS && updatedAt > ownMtime);
}

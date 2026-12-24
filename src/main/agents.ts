import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AgentInfo } from '../shared/contract';

const DEFAULT_NAMES: Record<string, string> = {
  orchestrator: 'Szef Wiktor',
  'prompt-engineer': 'Pola',
  researcher: 'Radek',
  'frontend-designer': 'Fila',
  'software-engineer': 'Szymon',
  'qa-debugger': 'Kuba',
  'game-dev': 'Gosia',
  'video-producer': 'Wojtek',
  'music-producer': 'Mela',
  marketer: 'Marta',
  'shopify-operator': 'Sonia',
  'sales-prospector': 'Sławek',
  'legal-advisor': 'Leon',
};

export function listAgents(repo: string, renamed: Record<string, string> = {}): AgentInfo[] {
  const dir = join(repo, '.claude', 'agents');
  let files: string[];
  try {
    files = readdirSync(dir).filter((file) => file.endsWith('.md'));
  } catch {
    return [];
  }
  return files.map((file) => {
    const id = file.slice(0, -3);
    const text = readFileSync(join(dir, file), 'utf8');
    const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
    const field = (key: string) => new RegExp(`^${key}:\\s*(.+)$`, 'm').exec(front)?.[1].trim();
    return {
      id,
      displayName: renamed[id] ?? DEFAULT_NAMES[id] ?? id,
      role: field('description') ?? '',
      color: field('color'),
    };
  });
}

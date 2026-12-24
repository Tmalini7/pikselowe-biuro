import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface ChatMeta {
  projectId: string;
  agentId: string;
  /** transcript mtime after our own last write, so it is not mistaken for foreign activity */
  ownMtime?: number;
}

export interface StoreData {
  names: Record<string, string>;
  chats: Record<string, ChatMeta>;
}

/** Small JSON file in userData. A damaged file is treated as empty, after a copy is put aside. */
export class Store {
  data: StoreData = { names: {}, chats: {} };

  constructor(private file: string) {
    try {
      const raw = JSON.parse(readFileSync(file, 'utf8'));
      this.data = { names: { ...raw?.names }, chats: { ...raw?.chats } };
    } catch {
      // First run, or a damaged file: the next save would overwrite it, so keep a copy.
      if (existsSync(file)) copyFileSync(file, `${file}.uszkodzony-${Date.now()}`);
    }
  }

  save(): void {
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data, null, 2), 'utf8');
    renameSync(`${this.file}.tmp`, this.file);
  }
}

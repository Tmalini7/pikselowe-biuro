import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { transcriptDir } from '../src/main/history';

export function fixtureRepo() {
  const root = mkdtempSync(join(tmpdir(), 'office-'));
  const repo = join(root, 'repo');
  const claude = join(root, 'claude');
  mkdirSync(join(repo, '.claude', 'agents'), { recursive: true });
  for (const name of ['orchestrator', 'researcher']) {
    writeFileSync(join(repo, '.claude', 'agents', `${name}.md`), `---\nname: ${name}\ndescription: Opis\n---\n`);
  }
  mkdirSync(transcriptDir(repo, claude), { recursive: true });
  return { root, repo, claude };
}

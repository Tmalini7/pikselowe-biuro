import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { ProjectInfo } from '../shared/contract';

export const GENERAL = '_general';
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/;

/** Turns a free-form title into a folder name that cannot leave projects/. */
export function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  if (!slug) throw new Error('Nazwa projektu musi zawierać litery lub cyfry.');
  return RESERVED.test(slug) ? `projekt-${slug}` : slug;
}

function readTitle(dir: string, fallback: string): string {
  try {
    const heading = /^#\s+(.+)$/m.exec(readFileSync(join(dir, 'BRIEF.md'), 'utf8'));
    return heading ? heading[1].trim().slice(0, 100) : fallback;
  } catch {
    return fallback;
  }
}

export function listProjects(repo: string): ProjectInfo[] {
  const root = join(repo, 'projects');
  let names: string[] = [];
  try {
    names = readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== GENERAL)
      .map((entry) => entry.name);
  } catch {
    // no projects/ folder yet
  }
  const projects = names.map((id) => {
    const path = join(root, id);
    return { id, title: readTitle(path, id), path, updatedAt: statSync(path).mtimeMs, chatCount: 0 };
  });
  return [{ id: GENERAL, title: 'Ogólne', path: repo, updatedAt: 0, chatCount: 0 }, ...projects];
}

export function createProject(repo: string, title: string, idea: string): ProjectInfo {
  const root = join(repo, 'projects');
  const base = slugify(title);
  mkdirSync(root, { recursive: true });
  let id = base;
  for (let n = 2; ; n++) {
    const path = resolve(root, id);
    if (dirname(path) !== resolve(root)) throw new Error('Niedozwolona nazwa projektu.');
    try {
      mkdirSync(path); // fails when it already exists, so nothing is ever overwritten
      const cleanTitle = title.replace(/\s+/g, ' ').trim();
      writeFileSync(join(path, 'BRIEF.md'), `# ${cleanTitle}\n\n${idea.trim() || '[DO UZUPEŁNIENIA]'}\n`, 'utf8');
      return { id, title: cleanTitle, path, updatedAt: Date.now(), chatCount: 0 };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      id = `${base}-${n}`;
    }
  }
}

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createProject, listProjects, slugify } from '../src/main/projects';
import { fixtureRepo } from './helpers';

describe('project names', () => {
  it('makes safe folder names from Polish titles', () => {
    expect(slugify('Gra o Żółwiach!')).toBe('gra-o-zolwiach');
    expect(slugify('CON')).toBe('projekt-con');
    expect(slugify('a'.repeat(200))).toHaveLength(60);
  });

  it.each(['../../etc', '..\\..\\Windows', '/abs', 'C:\\temp', 'a/../../b', 'x\0y'])('never leaves projects/ for %j', (title) => {
    const { repo, root } = fixtureRepo();
    const project = createProject(repo, title, '');
    expect(project.id).toMatch(/^[a-z0-9-]+$/);
    expect(existsSync(join(repo, 'projects', project.id, 'BRIEF.md'))).toBe(true);
    expect(readdirSync(root).sort()).toEqual(['claude', 'repo']);
  });

  it.each(['', '   ', '..', '///', '🎿'])('rejects %j', (title) => {
    expect(() => createProject(fixtureRepo().repo, title, '')).toThrow();
  });

  it('never overwrites an existing project', () => {
    const { repo } = fixtureRepo();
    createProject(repo, 'Sklep', 'pierwszy');
    expect(createProject(repo, 'sklep', 'drugi').id).toBe('sklep-2');
    expect(readFileSync(join(repo, 'projects', 'sklep', 'BRIEF.md'), 'utf8')).toContain('pierwszy');
    expect(listProjects(repo).map((p) => p.id)).toEqual(['_general', 'sklep', 'sklep-2']);
  });
});

import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { isWebLink } from '../src/main/links';
import { Store } from '../src/main/store';
import type { OfficeApi } from '../src/shared/contract';

it('keeps a copy of a damaged file before overwriting it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'office-'));
  const file = join(dir, 'office.json');
  new Store(file).save();
  expect(readdirSync(dir)).toEqual(['office.json']);
  writeFileSync(file, '{"names":{"a":"Zenek"');
  const store = new Store(file);
  store.save();
  const copy = readdirSync(dir).find((name) => name.includes('uszkodzony'))!;
  expect(readFileSync(join(dir, copy), 'utf8')).toContain('Zenek');
  expect(new Store(file).data).toEqual({ names: {}, chats: {} });
});

it('opens only web links outside the app', () => {
  expect(['https://example.com/a', 'http://localhost:5173'].every(isWebLink)).toBe(true);
  expect(['file:///C:/Windows/System32/calc.exe', 'ms-settings:', 'javascript:alert(1)', 'C:\\x.exe', ''].some(isWebLink)).toBe(false);
});

it('does not send while Claude Code is unavailable, not even with Enter', async () => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.stubGlobal('window', globalThis);
  const { Store: WindowStore } = await import('../src/renderer/store');
  const send = vi.fn(async () => ({ chatId: 'c' }));
  const store = new WindowStore({ onEvent: () => () => {}, send, listChats: async () => [] } as unknown as OfficeApi);
  store.agentId = 'marketer';
  store.draft = 'hej';
  store.health = { ok: false };
  await store.send();
  expect(send).not.toHaveBeenCalled();
  expect(store.draft).toBe('hej');
  store.health = { ok: true };
  await store.send();
  expect(send).toHaveBeenCalledOnce();
  vi.unstubAllGlobals();
});

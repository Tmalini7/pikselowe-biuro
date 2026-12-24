import { describe, expect, it } from 'vitest';
import { isBusyElsewhere, listTranscripts, parseTranscript } from '../src/main/history';

const row = (value: object) => JSON.stringify(value);
const user = (content: unknown, extra: object = {}) => row({ type: 'user', uuid: 'u', message: { content }, ...extra });

describe('transcripts', () => {
  it('survives damaged and unknown lines', () => {
    const text = [
      '{"type":"user","message":',
      'null',
      '42',
      '',
      row({ type: 'brand-new-type' }),
      row({ type: 'assistant' }),
      row({ type: 'assistant', message: { content: [null, { type: 'text' }] } }),
      row({ type: 'agent-setting', agentSetting: 'researcher' }),
      user('Cześć', { timestamp: 'not a date' }),
      row({ type: 'assistant', uuid: 'a', message: { content: [{ type: 'text', text: 'Hej' }] } }),
      '{"type":"assist',
    ].join('\n');
    const result = parseTranscript(text);
    expect(result.items.map((i) => i.kind)).toEqual(['user', 'agent']);
    expect(result).toMatchObject({ title: 'Cześć', agentId: 'researcher' });
  });

  it('shows only what a person typed', () => {
    const result = parseTranscript(
      [
        user('<command-name>/clear</command-name>'),
        user('meta', { isMeta: true }),
        user('from agent', { origin: { kind: 'peer' } }),
        user('subagent', { isSidechain: true }),
        user([{ type: 'text', text: '[Request interrupted by user]' }]),
        user('prawdziwa', { origin: { kind: 'human' } }),
      ].join('\n'),
    );
    expect(result.items).toMatchObject([{ text: 'prawdziwa' }]);
  });

  it('hides the wrapper around pasted text', () => {
    expect(parseTranscript(user('<pasted_content id="1">\n/start\n</pasted_content id="1">')).title).toBe('/start');
  });

  it('returns nothing for a missing folder', () => {
    expect(listTranscripts('Z:/does-not-exist')).toEqual([]);
  });

  it('detects a chat used elsewhere', () => {
    const now = 1_000_000;
    expect(isBusyElsewhere('a', 0, new Set(['a']), 0, now)).toBe(true);
    expect(isBusyElsewhere('a', now - 1000, new Set(), 0, now)).toBe(true);
    expect(isBusyElsewhere('a', now - 1000, new Set(), now - 1000, now)).toBe(false);
    expect(isBusyElsewhere('a', now - 200_000, new Set(), 0, now)).toBe(false);
  });
});

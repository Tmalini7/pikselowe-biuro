import { describe, expect, it } from 'vitest';
import { createScrollGate } from '../src/renderer/ui/scroll-gate';

const area = (scrollHeight: number, clientHeight = 100) => ({ scrollTop: 0, clientHeight, scrollHeight });

describe('"Zezwól" waits until the whole action was shown', () => {
  it('is open at once when everything fits', () => {
    expect(createScrollGate([area(100), area(40)]).check()).toBe(true);
  });

  it('needs every area scrolled to its end, and then stays open', () => {
    const [body, detail] = [area(300), area(900)];
    const gate = createScrollGate([body, detail]);
    expect(gate.check()).toBe(false);
    detail.scrollTop = 800;
    expect(gate.check()).toBe(false);
    body.scrollTop = 199; // rounding on scaled displays
    expect(gate.check()).toBe(true);
    body.scrollTop = 0;
    expect(gate.check()).toBe(true);
  });

  it('stays closed while the prompt is hidden', () => {
    expect(createScrollGate([area(0, 0)]).check()).toBe(false);
  });
});

// Own 5x7 bitmap font with Polish diacritics. Each row is one base-32 digit (5 bits).
const BASE: Record<string, string> = {
  A: 'ehhvhhh', B: 'uhhuhhu', C: 'ehggghe', D: 'uhhhhhu', E: 'vgguggv', F: 'vgguggg', G: 'ehgnhhf',
  H: 'hhhvhhh', I: 'e44444e', J: '72222ic', K: 'hikokih', L: 'ggggggv', M: 'hrllhhh', N: 'hhpljhh',
  O: 'ehhhhhe', P: 'uhhuggg', Q: 'ehhhlid', R: 'uhhukih', S: 'fgge11u', T: 'v444444', U: 'hhhhhhe',
  V: 'hhhhha4', W: 'hhhllla', X: 'hha4ahh', Y: 'hha4444', Z: 'v1248gv',
  a: '00e1fhf', b: 'ggmphhu', c: '00egghe', d: '11djhhf', e: '00ehvge', f: '698s888', g: '00fhhf1e0',
  h: 'ggmphhh', i: '40c444e', j: '2062222ic', k: 'ggikoki', l: 'c44444e', m: '00qllhh', n: '00mphhh',
  o: '00ehhhe', p: '00uhhugg', q: '00fhhf11', r: '00mpggg', s: '00fge1u', t: '88s8896', u: '00hhhjd',
  v: '00hhha4', w: '00hhlla', x: '00ha4ah', y: '00hhhf1e', z: '00v248v',
  '0': 'ehjlphe', '1': '4c4444e', '2': 'eh1248v', '3': 'v2421he', '4': '26aiv22', '5': 'vgu11he',
  '6': '68guhhe', '7': 'v124888', '8': 'ehhehhe', '9': 'ehhf12c',
  ' ': '0000000', '.': '0000004', ',': '0000048', '-': '000e000', ':': '0040040', '!': '4444404',
  '?': 'eh12404', "'": '4400000', '(': '2444442', ')': '8444448', '/': '1224488', '+': '044v440',
  _: '000000v', '&': 'cik8lid', '…': '000000l',
};

type Mark = 'acute' | 'dot' | 'ogonek';
const ACCENTED: Record<string, [string, Mark]> = {
  ą: ['a', 'ogonek'], ć: ['c', 'acute'], ę: ['e', 'ogonek'], ń: ['n', 'acute'], ó: ['o', 'acute'],
  ś: ['s', 'acute'], ź: ['z', 'acute'], ż: ['z', 'dot'], Ą: ['A', 'ogonek'], Ć: ['C', 'acute'],
  Ę: ['E', 'ogonek'], Ń: ['N', 'acute'], Ó: ['O', 'acute'], Ś: ['S', 'acute'], Ź: ['Z', 'acute'],
  Ż: ['Z', 'dot'],
};
const SPECIAL: Record<string, string> = { ł: 'c46c44e', Ł: 'ggkoggv' };

export const GLYPH_ADVANCE = 6;

export const textWidth = (text: string): number => Math.max(0, [...text].length * GLYPH_ADVANCE - 1);

export function fitText(text: string, maxWidth: number): string {
  const chars = [...text];
  const max = Math.floor((maxWidth + 1) / GLYPH_ADVANCE);
  return chars.length <= max ? text : chars.slice(0, Math.max(1, max - 1)).join('') + '…';
}

function drawRows(ctx: CanvasRenderingContext2D, rows: string, x: number, y: number): void {
  const clean = rows.replace(/ /g, '');
  for (let row = 0; row < clean.length; row++) {
    const bits = parseInt(clean[row]!, 32);
    for (let col = 0; col < 5; col++) {
      if (bits & (16 >> col)) ctx.fillRect(x + col, y + row, 1, 1);
    }
  }
}

/** y is the top of a capital letter. */
export function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string): void {
  ctx.fillStyle = color;
  let cx = Math.round(x);
  for (const char of text) {
    const accented = ACCENTED[char];
    const base = accented ? accented[0] : char;
    drawRows(ctx, SPECIAL[base] ?? BASE[base] ?? BASE['?']!, cx, y);
    if (accented) {
      const mark = accented[1];
      const lower = base === base.toLowerCase();
      if (mark === 'ogonek') drawRows(ctx, '23', cx, y + 7);
      else drawRows(ctx, mark === 'acute' ? '24' : '04', cx, y + (lower ? 0 : -2));
    }
    cx += GLYPH_ADVANCE;
  }
}

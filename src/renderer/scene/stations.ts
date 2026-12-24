// Role-specific furniture. Coordinates are relative to the station cell (CELL_W x CELL_H).
export const CELL_W = 68;
export const CELL_H = 64;
/** top-left of the seated character inside a cell */
export const SEAT_X = 26;
export const SEAT_Y = 14;

type Rect = (color: string, x: number, y: number, w: number, h: number) => void;

const painter = (ctx: CanvasRenderingContext2D, ox: number, oy: number): Rect => (color, x, y, w, h) => {
  ctx.fillStyle = color;
  ctx.fillRect(ox + x, oy + y, w, h);
};

const INK = '#1a1428';
const WOOD = '#b98255';
const WOOD_DARK = '#8a5a3a';
const WOOD_LIGHT = '#d7a06c';

function frame(r: Rect, x: number, y: number, w: number, h: number, fill: string): void {
  r(INK, x, y, w, h);
  r(fill, x + 1, y + 1, w - 2, h - 2);
}

/** Things behind the character: boards, shelves, posters. */
export function drawBack(ctx: CanvasRenderingContext2D, id: string, ox: number, oy: number): void {
  const r = painter(ctx, ox, oy);
  // chair back
  r(INK, 26, 22, 16, 14);
  r('#57496f', 27, 23, 14, 12);
  switch (id) {
    case 'orchestrator':
      frame(r, 2, 8, 22, 18, '#c99a63');
      for (const [x, y, c] of [[5, 11, '#fff3b0'], [13, 11, '#b7f0d3'], [5, 18, '#ffc4d6'], [13, 19, '#cfe3ff']] as const) { r(c, x, y, 6, 5); r('#d0473f', x + 2, y, 2, 1); }
      r('#6b4a86', 24, 20, 20, 2);
      break;
    case 'prompt-engineer':
      frame(r, 4, 9, 18, 12, '#fdf7e3'); r('#fdf7e3', 8, 21, 3, 2); r('#7a6fa0', 7, 12, 11, 1); r('#7a6fa0', 7, 15, 8, 1); r('#c2487a', 7, 18, 6, 1);
      frame(r, 48, 14, 15, 10, '#b7f0d3'); r(INK, 51, 18, 2, 2); r(INK, 55, 18, 2, 2); r(INK, 59, 18, 2, 2);
      break;
    case 'researcher':
      r(INK, 50, 8, 13, 13); r('#4f8fd8', 51, 9, 11, 11); r('#6fbf73', 53, 10, 4, 4); r('#6fbf73', 57, 15, 4, 3); r(WOOD_DARK, 55, 21, 3, 5);
      for (const [y, c, w] of [[22, '#c94b4b', 14], [18, '#3f6fc4', 12], [14, '#d9b23c', 13], [10, '#3d9463', 10]] as const) { r(INK, 4, y, w, 5); r(c, 5, y + 1, w - 2, 3); r('#fdf7e3', w + 1, y + 1, 2, 3); }
      break;
    case 'frontend-designer':
      frame(r, 3, 8, 20, 16, '#fdf7e3');
      ['#e76fa4', '#ffc15a', '#7fe0b8', '#8fc2ff', '#9b7bea', '#ff7d7d'].forEach((c, i) => r(c, 5 + (i % 3) * 6, 10 + Math.floor(i / 3) * 6, 5, 5));
      break;
    case 'software-engineer':
      frame(r, 3, 6, 20, 8, '#2b2645'); r('#7fe0b8', 5, 9, 2, 2); r('#7fe0b8', 8, 10, 9, 1);
      break;
    case 'qa-debugger':
      frame(r, 4, 8, 19, 17, '#fdf7e3');
      r('#c94b4b', 10, 13, 7, 8); r(INK, 11, 11, 5, 3); r(INK, 13, 14, 1, 7);
      for (const y of [14, 17, 20]) { r(INK, 8, y, 2, 1); r(INK, 17, y, 2, 1); }
      break;
    case 'game-dev':
      frame(r, 2, 9, 22, 17, '#8d6fc0'); r('#1b1730', 5, 12, 13, 10); r('#ffc15a', 20, 13, 2, 2); r('#ff7d7d', 20, 17, 2, 2); r(INK, 7, 6, 1, 3); r(INK, 16, 5, 1, 4);
      break;
    case 'video-producer':
      r(INK, 8, 22, 2, 14); r(INK, 3, 34, 4, 2); r(INK, 12, 34, 4, 2);
      frame(r, 2, 12, 18, 11, '#57607a'); r(INK, 19, 14, 5, 7); r('#8fc2ff', 21, 16, 2, 3); frame(r, 4, 7, 6, 6, '#57607a'); frame(r, 11, 7, 6, 6, '#57607a');
      break;
    case 'music-producer':
      for (const x of [3, 51]) { frame(r, x, 12, 14, 22, '#4a3f6b'); r(INK, x + 4, 15, 6, 6); r('#8d84ad', x + 6, 17, 2, 2); r(INK, x + 3, 23, 8, 8); r('#8d84ad', x + 5, 25, 4, 4); }
      r('#ffd86b', 20, 6, 1, 6); r('#ffd86b', 18, 11, 3, 2);
      break;
    case 'marketer':
      frame(r, 3, 8, 20, 17, '#fdf7e3'); r('#b8438f', 6, 19, 3, 4); r('#b8438f', 11, 16, 3, 7); r('#b8438f', 16, 11, 3, 12); r('#3d9463', 6, 14, 3, 1); r('#3d9463', 9, 12, 4, 1); r('#3d9463', 13, 10, 3, 1);
      break;
    case 'shopify-operator':
      for (const [x, y, w, h] of [[2, 22, 17, 14], [5, 10, 13, 12], [50, 25, 15, 11]] as const) { frame(r, x, y, w, h, '#d9a86a'); r('#f3deb0', x + Math.floor(w / 2) - 1, y + 1, 3, h - 2); }
      break;
    case 'sales-prospector':
      frame(r, 2, 8, 22, 17, '#bfe0b0'); r('#8fc2ff', 3, 9, 7, 8); r('#8fc2ff', 8, 15, 4, 9);
      for (const [x, y] of [[13, 12], [18, 18], [6, 20]] as const) { r('#d0473f', x, y, 3, 3); r(INK, x + 1, y + 3, 1, 2); }
      break;
    case 'legal-advisor': {
      frame(r, 1, 4, 23, 34, WOOD_DARK);
      const colors = ['#7a2f3b', '#2f4d7a', '#2f6b4a', '#c9a13c', '#57496f'];
      for (let row = 0; row < 3; row++) {
        for (let i = 0; i < 6; i++) r(colors[(i + row * 2) % colors.length]!, 3 + i * 3, 6 + row * 11 + (i % 3 === 1 ? 2 : 0), 2, 9 - (i % 3 === 1 ? 2 : 0));
        r(WOOD_LIGHT, 2, 15 + row * 11, 21, 2);
      }
      break;
    }
  }
}

/** Desk and everything on it. `active` lights screens; `tick` animates them only then. */
export function drawFront(ctx: CanvasRenderingContext2D, id: string, ox: number, oy: number, active: boolean, tick: number): void {
  const r = painter(ctx, ox, oy);
  const phase = active ? tick % 4 : 0;
  // desk
  r('#0000002e', 9, 47, 54, 3);
  r(INK, 7, 31, 54, 9);
  r(WOOD_LIGHT, 8, 32, 52, 3);
  r(WOOD, 8, 35, 52, 4);
  r(INK, 9, 39, 50, 8);
  r(WOOD_DARK, 10, 39, 48, 7);
  r(WOOD, 22, 40, 24, 5);
  r(INK, 32, 42, 4, 1);

  const monitor = (x: number, y: number, w: number, h: number, lines: string) => {
    frame(r, x, y, w, h, '#3a3456');
    r(active ? '#1f3a4a' : '#211d33', x + 2, y + 2, w - 4, h - 4);
    if (active) for (let i = 0; i < h - 5; i += 2) r(lines, x + 3, y + 3 + i, 2 + ((i * 3 + phase * 3) % Math.max(2, w - 7)), 1);
    r(INK, x + Math.floor(w / 2) - 2, y + h, 4, 2);
  };
  const mug = (x: number, color: string) => { r(INK, x, 27, 6, 7); r(color, x + 1, 28, 4, 5); r(INK, x + 6, 29, 1, 3); };
  const paper = (x: number) => { r(INK, x, 30, 11, 5); r('#fdf7e3', x + 1, 31, 9, 3); r('#8b86a0', x + 2, 32, 6, 1); };

  switch (id) {
    case 'orchestrator':
      paper(11); r(INK, 45, 24, 9, 9); r('#ffc15a', 46, 25, 7, 6); r('#ffc15a', 48, 31, 3, 2); r('#fff3b0', 47, 26, 2, 3); mug(54, '#c94b4b');
      break;
    case 'prompt-engineer':
      frame(r, 10, 24, 15, 10, '#2f8f9d'); r('#fdf7e3', 13, 20, 9, 6); r('#7a6fa0', 15, 22, 5, 1); for (let i = 0; i < 4; i++) r('#fdf7e3', 12 + i * 3, 30, 2, 2);
      mug(51, '#b7f0d3');
      break;
    case 'researcher':
      paper(10); r(INK, 45, 23, 9, 9); r('#a9dcff', 46, 24, 7, 7); r('#ffffff', 47, 25, 2, 2); r(INK, 52, 31, 3, 3); r(INK, 54, 33, 3, 3);
      break;
    case 'frontend-designer':
      monitor(43, 17, 20, 15, '#e76fa4'); if (active) { r('#ffc15a', 46 + phase * 3, 26, 3, 3); r('#7fe0b8', 55, 21, 4, 3); }
      frame(r, 9, 30, 17, 6, '#2b2645'); r('#e76fa4', 19 + (active ? phase : 0), 28, 1, 5);
      break;
    case 'software-engineer':
      monitor(4, 17, 20, 15, '#7fe0b8'); monitor(44, 17, 20, 15, '#8fc2ff'); frame(r, 26, 34, 16, 4, '#8d84ad');
      break;
    case 'qa-debugger':
      monitor(43, 17, 20, 15, '#ff9a8a');
      r(INK, 11, 22, 11, 12); r('#cfeaf2', 12, 25, 9, 8); r('#c9a13c', 12, 22, 9, 3); r('#3d9463', 15, 28 + (active ? phase % 2 : 1), 3, 3); r(INK, 14, 29, 1, 1); r(INK, 18, 29, 1, 1);
      break;
    case 'game-dev':
      if (active) { r('#7fe0b8', 6, 22, 4, 2); r('#ff7d7d', 10 + phase * 2, 17, 2, 2); r('#ffc15a', 8, 13 + phase, 2, 2); }
      frame(r, 43, 27, 18, 7, '#4a3f6b'); r('#7fe0b8', 46, 30, 2, 1); r('#ffc15a', 57, 29, 2, 2);
      frame(r, 26, 33, 16, 7, '#e9e4f5'); r(INK, 29, 36, 4, 1); r(INK, 30, 35, 1, 3); r('#ff7d7d', 37, 35, 2, 2); r('#8fc2ff', 35, 37, 1, 1);
      break;
    case 'video-producer':
      monitor(43, 17, 20, 15, '#d9b23c');
      r(INK, 24, 29, 20, 10); r('#fdf7e3', 25, 33, 18, 5); r('#57496f', 25, 30, 18, 2); for (let i = 0; i < 4; i++) r('#fdf7e3', 26 + i * 5, 30, 2, 2); r('#8b86a0', 27, 35, 12, 1);
      break;
    case 'music-producer':
      r(INK, 12, 33, 44, 9); r('#fdf7e3', 13, 34, 42, 7);
      for (let i = 0; i < 14; i++) { r('#8b86a0', 13 + i * 3, 34, 1, 7); if (i % 7 !== 2 && i % 7 !== 6) r(INK, 15 + i * 3, 34, 2, 4); }
      if (active) { r('#7fe0b8', 13 + phase * 9, 39, 2, 2); for (let i = 0; i < 4; i++) r('#7fe0b8', 58 + i * 2, 10 - ((phase + i) % 3) * 2, 1, 2 + ((phase + i) % 3) * 2); }
      break;
    case 'marketer':
      monitor(43, 17, 20, 15, '#e76fa4');
      r(INK, 9, 26, 6, 8); r('#ffc15a', 10, 27, 4, 6); r(INK, 14, 24, 5, 12); r('#ffc15a', 15, 25, 3, 10); r(INK, 19, 22, 3, 16); r('#fdf7e3', 20, 23, 1, 14);
      break;
    case 'shopify-operator':
      monitor(43, 17, 20, 15, '#a8e08a');
      frame(r, 10, 24, 14, 12, '#6aa84f'); r(INK, 13, 20, 8, 1); r(INK, 13, 20, 1, 5); r(INK, 20, 20, 1, 5); r('#fdf7e3', 15, 28, 4, 4);
      break;
    case 'sales-prospector':
      paper(10); frame(r, 44, 28, 17, 8, '#c94b4b'); r(INK, 44, 25, 6, 4); r(INK, 55, 25, 6, 4); r(INK, 49, 26, 7, 2); r('#fdf7e3', 50, 31, 5, 3);
      break;
    case 'legal-advisor':
      paper(28); r('#c9a13c', 52, 17, 1, 16); r('#c9a13c', 45, 19, 15, 1); r('#c9a13c', 45, 20, 1, 5); r('#c9a13c', 59, 20, 1, 5); r('#ffd86b', 42, 25, 7, 2); r('#ffd86b', 56, 25, 7, 2); r('#c9a13c', 48, 32, 9, 2);
      break;
    default:
      monitor(43, 17, 20, 15, '#b7aed6'); mug(12, '#8fc2ff');
  }
}

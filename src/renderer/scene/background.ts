// Static room: floor, wall, windows showing the real time of day, decorations.
import { CELL_H, CELL_W } from './stations';
import { WALL_H, type Layout } from './layout';

interface Sky { top: string; bottom: string; night: boolean }

export function skyFor(hour: number): Sky {
  if (hour >= 5 && hour < 8) return { top: '#7a6fb0', bottom: '#f7b48a', night: false };
  if (hour >= 8 && hour < 16) return { top: '#77bdf0', bottom: '#cdeaff', night: false };
  if (hour >= 16 && hour < 19) return { top: '#5a4a8c', bottom: '#f08a63', night: false };
  return { top: '#141233', bottom: '#2c2a5e', night: true };
}

export function drawBackground(ctx: CanvasRenderingContext2D, layout: Layout, now: Date): void {
  const { width: w, height: h } = layout;
  const r = (color: string, x: number, y: number, rw: number, rh: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, rw, rh);
  };
  const sky = skyFor(now.getHours());
  const crop = WALL_H - layout.wall;

  // everything on the wall is drawn shifted up when the wall is cropped
  // floor planks
  r('#7b5244', 0, layout.wall, w, h - layout.wall);
  for (let y = layout.wall, row = 0; y < h; y += 10, row++) {
    r('#6d473c', 0, y + 9, w, 1);
    r('#84594a', 0, y, w, 1);
    for (let x = (row * 23) % 47; x < w; x += 47) r('#6d473c', x, y, 1, 9);
  }
  // wall
  ctx.save();
  ctx.translate(0, -crop);
  r('#2f4f5c', 0, 0, w, WALL_H - 2);
  for (let x = 6; x < w; x += 12) r('#335763', x, 0, 4, WALL_H - 4);
  r('#1a1428', 0, WALL_H - 3, w, 1);
  r('#c99a63', 0, WALL_H - 2, w, 2);
  r('#00000030', 0, WALL_H, w, 3);

  // windows
  for (let x = 16; x + 40 < w - 34; x += 74) {
    r('#1a1428', x, 3, 40, 22);
    r('#e9dcc3', x + 1, 4, 38, 20);
    r(sky.top, x + 3, 6, 34, 9);
    r(sky.bottom, x + 3, 15, 34, 7);
    if (sky.night) {
      for (const [sx, sy] of [[7, 8], [17, 11], [30, 7], [34, 13]] as const) r('#fff3b0', x + sx, sy, 1, 1);
    } else {
      r('#ffffffcc', x + 8 + (x % 9), 9, 9, 2);
      r('#ffffffcc', x + 11 + (x % 9), 8, 4, 1);
    }
    // town silhouette
    for (let i = 0; i < 34; i += 6) {
      const bh = 3 + ((x + i * 5) % 5);
      r(sky.night ? '#0d0b22' : '#54607f', x + 3 + i, 22 - bh, 5, bh);
      if (sky.night && (i + x) % 4 === 0) r('#ffd86b', x + 4 + i, 23 - bh, 1, 1);
    }
    r('#e9dcc3', x + 19, 6, 2, 16);
    if (sky.night) r('#ffd86b14', x - 6, WALL_H, 52, 12);
    else r('#fff6d018', x + 4, WALL_H, 40, 24);
  }

  // clock with the real time
  const cx = w - 26;
  r('#1a1428', cx, 5, 17, 17);
  r('#fdf7e3', cx + 2, 7, 13, 13);
  const hand = (turn: number, len: number, color: string) => {
    for (let i = 0; i <= len; i++) r(color, cx + 8 + Math.round(Math.sin(turn * Math.PI * 2) * i), 13 - Math.round(Math.cos(turn * Math.PI * 2) * i), 1, 1);
  };
  hand((now.getHours() % 12) / 12 + now.getMinutes() / 720, 3, '#1a1428');
  hand(now.getMinutes() / 60, 5, '#c94b4b');

  ctx.restore();

  // rugs between rows
  const occupied = layout.cells;
  for (const cell of occupied) {
    r('#00000018', cell.x + 4, cell.y + 30, CELL_W - 8, 22);
    r('#ffffff0d', cell.x + 6, cell.y + 32, CELL_W - 12, 18);
  }

  // plants and a coffee corner in free space
  const free = (x: number, y: number, fw: number, fh: number) =>
    occupied.every((c) => x + fw <= c.x || x >= c.x + CELL_W || y + fh <= c.y || y >= c.y + CELL_H);
  const plant = (x: number, y: number) => {
    r('#00000030', x + 1, y + 19, 12, 2);
    r('#1a1428', x + 2, y + 12, 10, 8); r('#c9704a', x + 3, y + 13, 8, 6);
    r('#2f6b4a', x + 4, y + 2, 6, 11); r('#3d9463', x, y + 5, 5, 6); r('#3d9463', x + 9, y + 3, 5, 6); r('#6fbf73', x + 5, y, 4, 5);
  };
  const coffee = (x: number, y: number) => {
    r('#00000030', x, y + 22, 20, 2);
    r('#1a1428', x, y, 18, 23); r('#8d84ad', x + 1, y + 1, 16, 21); r('#1a1428', x + 4, y + 8, 10, 8);
    r('#fdf7e3', x + 7, y + 12, 4, 4); r('#ff7d7d', x + 3, y + 3, 2, 2); r('#7fe0b8', x + 7, y + 3, 2, 2);
  };
  const spots: [number, number][] = [[2, layout.wall + 2], [w - 16, layout.wall + 2], [2, h - 24], [w - 16, h - 24], [2, Math.floor(h / 2)], [w - 16, Math.floor(h / 2)]];
  spots.forEach(([x, y]) => { if (free(x, y, 14, 21)) plant(x, y); });
  for (const [x, y] of [[w - 40, h - 28], [22, h - 28], [Math.floor(w / 2) - 9, h - 28]] as const) {
    if (free(x, y, 18, 23)) { coffee(x, y); break; }
  }
}

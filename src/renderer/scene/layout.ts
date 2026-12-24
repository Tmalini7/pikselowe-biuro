import { CELL_H, CELL_W } from './stations';

export const WALL_H = 30;

export interface Layout {
  /** device pixels per scene pixel, always an integer */
  scale: number;
  width: number;
  height: number;
  cells: { x: number; y: number }[];
  /** lower than WALL_H when a short window needs the wall cropped */
  wall: number;
  columns: number;
}

const MIN_WALL = 10;

/**
 * Largest integer scale at which all stations fit, with the column count that matches the area best.
 * Below `minScale` the scene scrolls instead of shrinking into something unreadable.
 */
export function computeLayout(deviceW: number, deviceH: number, count: number, minScale = 2): Layout {
  const n = Math.max(1, count);
  for (let scale = Math.max(8, minScale); scale >= minScale; scale--) {
    const width = Math.floor(deviceW / scale);
    const height = Math.floor(deviceH / scale);
    let best: { columns: number; score: number } | null = null;
    for (let columns = 3; columns <= Math.min(7, n + 2); columns++) {
      const rows = Math.ceil(n / columns);
      const needW = columns * CELL_W + 8;
      const needH = MIN_WALL + rows * CELL_H + 4;
      if (needW > width || needH > height) continue;
      // cropping the wall is a last resort
      const cropped = Math.max(0, WALL_H + rows * CELL_H + 4 - height);
      const score = Math.abs(needW / needH - width / height) + (columns * rows - n) * 0.04 + cropped * 0.05;
      if (!best || score < best.score) best = { columns, score };
    }
    if (!best && scale > minScale) continue;
    const columns = best?.columns ?? Math.max(3, Math.min(7, Math.floor((width - 8) / CELL_W)));
    const rows = Math.ceil(n / columns);
    const wall = Math.max(MIN_WALL, Math.min(WALL_H, height - rows * CELL_H - 4));
    const w = Math.max(width, columns * CELL_W + 8);
    const h = Math.max(height, wall + rows * CELL_H + 4);
    const gapX = Math.min(28, Math.floor((w - columns * CELL_W) / (columns + 1)));
    const gapY = Math.min(20, Math.max(0, Math.floor((h - wall - rows * CELL_H) / (rows + 1))));
    const left = Math.floor((w - columns * CELL_W - gapX * (columns - 1)) / 2);
    const top = wall + Math.max(0, Math.floor((h - wall - rows * CELL_H - gapY * (rows - 1)) / 2));
    // a single leftover desk goes to the front as the boss's, instead of trailing alone at the bottom
    const lead = n % columns === 1 && rows > 1 ? 1 : 0;
    const cells = Array.from({ length: n }, (_, i) => {
      const slot = lead && i > 0 ? i + columns - 1 : i;
      const row = Math.floor(slot / columns);
      const inRow = lead && row === 0 ? 1 : row === rows - 1 ? n + lead * (columns - 1) - row * columns : columns;
      const shift = Math.floor(((columns - inRow) * (CELL_W + gapX)) / 2);
      return { x: left + shift + (slot % columns) * (CELL_W + gapX), y: top + row * (CELL_H + gapY) };
    });
    return { scale, width: w, height: h, cells, columns, wall };
  }
  throw new Error('unreachable');
}

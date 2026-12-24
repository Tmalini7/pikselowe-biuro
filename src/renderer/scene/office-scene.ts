import type { AgentInfo, AgentStatus } from '../../shared/contract';
import { drawBackground } from './background';
import { drawCharacter, lookFor } from './characters';
import { drawText, fitText, textWidth } from './font';
import { computeLayout, type Layout } from './layout';
import { CELL_H, CELL_W, SEAT_X, SEAT_Y, drawBack, drawFront } from './stations';
import { STATUS_LABEL } from '../ui/dom';

export interface SceneAgent {
  info: AgentInfo;
  status: AgentStatus;
  activity?: string;
}

interface Walk {
  from: string;
  to: string;
  start: number;
  duration: number;
}

const ORDER = [
  'orchestrator', 'prompt-engineer', 'researcher', 'frontend-designer', 'software-engineer', 'qa-debugger',
  'game-dev', 'video-producer', 'music-producer', 'marketer', 'shopify-operator', 'sales-prospector', 'legal-advisor',
];
const orderOf = (id: string) => (ORDER.indexOf(id) + 1 || 99);

const HANDOVER_MS = 900;

export class OfficeScene {
  private readonly canvas = document.createElement('canvas');
  private readonly overlay = document.createElement('div');
  private readonly stage = document.createElement('div');
  private readonly background = document.createElement('canvas');
  private layout: Layout | null = null;
  private backgroundKey = '';
  private agents: SceneAgent[] = [];
  private selected: string | null = null;
  private walks: Walk[] = [];
  private buttons = new Map<string, { button: HTMLButtonElement; bubble: HTMLSpanElement }>();
  private focusId: string | null = null;
  private timer = 0;
  private tick = 0;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  /** exposed for performance checks */
  frames = 0;

  constructor(private readonly host: HTMLElement, private readonly onSelect: (agentId: string) => void) {
    this.stage.className = 'stage';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.overlay.className = 'stations';
    this.overlay.setAttribute('role', 'group');
    this.overlay.setAttribute('aria-label', 'Stanowiska w biurze. Strzałki przechodzą między postaciami.');
    this.stage.append(this.canvas, this.overlay);
    host.append(this.stage);
    new ResizeObserver(() => this.relayout()).observe(host);
    document.addEventListener('visibilitychange', () => this.schedule(true));
    addEventListener('focus', () => this.schedule(true));
    addEventListener('blur', () => this.schedule(true));
    this.reducedMotion.addEventListener('change', () => this.schedule(true));
    this.overlay.addEventListener('keydown', (e) => this.onKey(e));
  }

  setAgents(agents: SceneAgent[], selected: string | null): void {
    const sorted = [...agents].sort((a, b) => orderOf(a.info.id) - orderOf(b.info.id));
    const changedCount = sorted.length !== this.agents.length;
    this.agents = sorted;
    // someone who needs the user sits at their desk, not halfway across the room
    this.walks = this.walks.filter((w) => sorted.find((a) => a.info.id === w.from)?.status !== 'waiting');
    this.selected = selected;
    if (changedCount) this.relayout();
    else this.syncOverlay();
    this.schedule(true);
  }

  handoff(fromId: string, toId: string): void {
    const a = this.cellOf(fromId);
    const b = this.cellOf(toId);
    if (!a || !b || fromId === toId) return;
    // Without motion the paper simply lies on the colleague's desk for a moment.
    const distance = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    const duration = this.reducedMotion.matches ? 2500 : (distance / 90) * 2000 + HANDOVER_MS;
    this.walks = this.walks.filter((w) => w.from !== fromId);
    this.walks.push({ from: fromId, to: toId, start: performance.now(), duration });
    this.schedule(true);
  }

  private cellOf(id: string) {
    const i = this.agents.findIndex((a) => a.info.id === id);
    return i < 0 ? null : (this.layout?.cells[i] ?? null);
  }

  private relayout(): void {
    const { width, height } = this.host.getBoundingClientRect();
    if (!width || !height || !this.agents.length) return;
    const dpr = devicePixelRatio || 1;
    const fit = (cssWidth: number) =>
      computeLayout(Math.floor(cssWidth * dpr), Math.floor(height * dpr), this.agents.length, Math.max(1, Math.round(1.5 * dpr)));
    let layout = fit(width);
    // a vertical scrollbar takes room too; without this it would force a horizontal one
    if ((layout.height * layout.scale) / dpr > height + 1) layout = fit(width - 16);
    this.layout = layout;
    const { scale } = this.layout;
    const cssScale = scale / dpr;
    this.canvas.width = this.layout.width * scale;
    this.canvas.height = this.layout.height * scale;
    this.canvas.style.width = `${this.canvas.width / dpr}px`;
    this.canvas.style.height = `${this.canvas.height / dpr}px`;
    this.stage.style.width = this.canvas.style.width;
    this.stage.style.height = this.canvas.style.height;
    this.stage.style.setProperty('--px', `${cssScale}px`);
    this.backgroundKey = '';
    this.syncOverlay();
    this.draw();
    this.schedule(true);
  }

  private syncOverlay(): void {
    if (!this.layout) return;
    const { cells } = this.layout;
    if (!this.focusId || !this.agents.some((a) => a.info.id === this.focusId)) this.focusId = this.agents[0]?.info.id ?? null;
    this.agents.forEach((agent, i) => {
      const { id, displayName } = agent.info;
      let entry = this.buttons.get(id);
      if (!entry) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'station';
        const bubble = document.createElement('span');
        bubble.className = 'bubble';
        bubble.setAttribute('aria-hidden', 'true');
        button.append(bubble);
        button.addEventListener('click', () => { this.focusId = id; this.onSelect(id); });
        button.addEventListener('focus', () => { this.focusId = id; });
        this.overlay.append(button);
        entry = { button, bubble };
        this.buttons.set(id, entry);
      }
      const cell = cells[i]!;
      const s = entry.button.style;
      s.left = `calc(${cell.x} * var(--px))`;
      s.top = `calc(${cell.y} * var(--px))`;
      s.width = `calc(${CELL_W} * var(--px))`;
      s.height = `calc(${CELL_H} * var(--px))`;
      entry.button.tabIndex = id === this.focusId ? 0 : -1;
      entry.button.dataset.status = agent.status;
      entry.button.setAttribute('aria-pressed', String(id === this.selected));
      const detail = agent.activity && (agent.status === 'working' || agent.status === 'waiting') ? `: ${agent.activity}` : '';
      const label = `${displayName}, ${STATUS_LABEL[agent.status]}${detail}`;
      entry.button.setAttribute('aria-label', label);
      entry.button.title = label;
      entry.bubble.textContent =
        agent.status === 'working' ? (agent.activity ?? 'pracuje') : agent.status === 'waiting' ? 'Czeka na Ciebie' : '';
      entry.bubble.hidden = !entry.bubble.textContent;
    });
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.layout) return;
    const i = this.agents.findIndex((a) => a.info.id === this.focusId);
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -this.layout.columns, ArrowDown: this.layout.columns }[e.key];
    let next: number;
    if (step !== undefined) next = Math.min(this.agents.length - 1, Math.max(0, i + step));
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = this.agents.length - 1;
    else return;
    e.preventDefault();
    const id = this.agents[next]!.info.id;
    this.focusId = id;
    this.syncOverlay();
    this.buttons.get(id)?.button.focus();
  }

  /** Frame rate follows what is really happening: 2 fps when everyone is idle, none when hidden. */
  private schedule(now = false): void {
    clearTimeout(this.timer);
    if (document.hidden) return;
    const busy = this.walks.length > 0 || this.agents.some((a) => a.status === 'working' || a.status === 'thinking' || a.status === 'waiting');
    let delay = 500;
    if (this.walks.length && !this.reducedMotion.matches) delay = 50;
    else if (busy && !this.reducedMotion.matches) delay = document.hasFocus() ? 160 : 400;
    else if (!document.hasFocus()) delay = 2000;
    this.timer = window.setTimeout(() => {
      this.tick++;
      this.draw();
      this.schedule();
    }, now ? 0 : delay);
  }

  private draw(): void {
    const layout = this.layout;
    if (!layout) return;
    this.frames++;
    const ctx = this.canvas.getContext('2d')!;
    const now = new Date();
    const key = `${layout.width}x${layout.height}:${now.getHours()}:${now.getMinutes()}`;
    if (key !== this.backgroundKey) {
      this.backgroundKey = key;
      this.background.width = layout.width;
      this.background.height = layout.height;
      drawBackground(this.background.getContext('2d')!, layout, now);
    }
    ctx.setTransform(layout.scale, 0, 0, layout.scale, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.background, 0, 0);

    const time = performance.now();
    const still = this.reducedMotion.matches;
    this.walks = this.walks.filter((w) => time - w.start < w.duration);
    const away = new Set(still ? [] : this.walks.map((w) => w.from));

    this.agents.forEach((agent, i) => {
      const { id, displayName } = agent.info;
      const { x, y } = layout.cells[i]!;
      const status = agent.status;
      const look = lookFor(id);
      if (status === 'waiting') {
        const bright = still || this.tick % 4 < 2;
        ctx.fillStyle = bright ? '#ffc15a66' : '#ffc15a33';
        ctx.fillRect(x + 1, y + 11, CELL_W - 2, CELL_H - 12);
        ctx.fillStyle = '#ffc15a';
        ctx.fillRect(x + 1, y + 11, CELL_W - 2, 1);
        ctx.fillRect(x + 1, y + CELL_H - 2, CELL_W - 2, 1);
        ctx.fillRect(x + 1, y + 11, 1, CELL_H - 12);
        ctx.fillRect(x + CELL_W - 2, y + 11, 1, CELL_H - 12);
      }
      drawBack(ctx, id, x, y);
      if (!away.has(id)) {
        drawCharacter(ctx, look, x + SEAT_X, y + SEAT_Y, {
          // a short blink is the only idle motion, so it cannot be mistaken for work
          blink: !still && (this.tick + i * 7) % 23 === 0,
          typing: status === 'working',
          step: still ? 0 : this.tick % 2,
        });
      }
      drawFront(ctx, id, x, y, status === 'working' && !away.has(id), still ? 1 : this.tick);
      if (status === 'error') {
        ctx.fillStyle = '#b7aed6cc';
        const rise = still ? 0 : this.tick % 3;
        ctx.fillRect(x + 48, y + 20 - rise, 4, 3);
        ctx.fillRect(x + 51, y + 14 - rise, 5, 4);
      }
      this.drawMarker(ctx, status, x, y, still);

      const name = fitText(displayName, CELL_W - 2);
      const tw = textWidth(name);
      const tx = x + Math.floor((CELL_W - tw) / 2);
      const selected = id === this.selected;
      ctx.fillStyle = selected ? '#7fe0b8' : '#171427d9';
      ctx.fillRect(tx - 1, y + 50, tw + 2, 13);
      drawText(ctx, name, tx, y + 53, selected ? '#10231c' : '#fdf7ff');
    });

    for (const walk of this.walks) this.drawWalk(ctx, walk, time, still);
  }

  private drawMarker(ctx: CanvasRenderingContext2D, status: AgentStatus, x: number, y: number, still: boolean): void {
    const r = (c: string, dx: number, dy: number, w: number, h: number) => { ctx.fillStyle = c; ctx.fillRect(x + dx, y + dy, w, h); };
    const badge = (dx: number, dy: number, w: number, h: number, fill: string) => {
      r('#1a1428', dx, dy + 1, w, h - 2); r('#1a1428', dx + 1, dy, w - 2, h); r(fill, dx + 1, dy + 1, w - 2, h - 2);
    };
    if (status === 'thinking') {
      badge(42, 9, 19, 9, '#fdf7ff');
      r('#fdf7ff', 41, 19, 2, 2);
      const lit = still ? 3 : 1 + (this.tick % 3);
      for (let i = 0; i < lit; i++) r('#57496f', 45 + i * 5, 12, 3, 3);
    } else if (status === 'waiting') {
      const up = still ? 0 : this.tick % 2;
      badge(45, 14 - up, 13, 19, '#ffc15a');
      r('#1a1428', 50, 17 - up, 3, 8); r('#1a1428', 50, 27 - up, 3, 3);
    } else if (status === 'done') {
      badge(44, 10, 14, 12, '#7fe0b8');
      for (const [dx, dy] of [[47, 16], [48, 17], [49, 18], [50, 17], [51, 16], [52, 15], [53, 14]] as const) r('#10231c', dx, dy, 2, 2);
    } else if (status === 'error') {
      badge(44, 8, 14, 14, '#ff7d7d');
      for (let i = 0; i < 7; i++) { r('#1a1428', 47 + i, 11 + i, 2, 2); r('#1a1428', 53 - i, 11 + i, 2, 2); }
    }
  }

  private drawWalk(ctx: CanvasRenderingContext2D, walk: Walk, time: number, still: boolean): void {
    const a = this.cellOf(walk.from);
    const b = this.cellOf(walk.to);
    if (!a || !b) return;
    if (still) {
      ctx.fillStyle = '#1a1428'; ctx.fillRect(b.x + 27, b.y + 30, 14, 11);
      ctx.fillStyle = '#fdf7e3'; ctx.fillRect(b.x + 28, b.y + 31, 12, 9);
      return;
    }
    const start = { x: a.x + SEAT_X, y: a.y + SEAT_Y };
    const end = { x: b.x + SEAT_X + (a.x <= b.x ? -16 : 16), y: b.y + SEAT_Y + 4 };
    const aisle = start.y + 30;
    const path = [start, { x: start.x, y: aisle }, { x: end.x, y: aisle }, end];
    const lengths = path.slice(1).map((p, i) => Math.abs(p.x - path[i]!.x) + Math.abs(p.y - path[i]!.y));
    const total = lengths.reduce((s, l) => s + l, 0) || 1;
    const leg = (walk.duration - HANDOVER_MS) / 2;
    const t = time - walk.start;
    const back = t > leg + HANDOVER_MS;
    const handing = t > leg && !back;
    let dist = (handing ? 1 : back ? 1 - (t - leg - HANDOVER_MS) / leg : t / leg) * total;
    let pos = end;
    for (let i = 0; i < lengths.length; i++) {
      const len = lengths[i]!;
      if (dist <= len) {
        const f = len ? dist / len : 0;
        pos = { x: path[i]!.x + (path[i + 1]!.x - path[i]!.x) * f, y: path[i]!.y + (path[i + 1]!.y - path[i]!.y) * f };
        break;
      }
      dist -= len;
    }
    drawCharacter(ctx, lookFor(walk.from), Math.round(pos.x), Math.round(pos.y), {
      walking: !handing,
      step: Math.floor(time / 140) % 2,
      holdingPaper: !back,
    });
  }
}

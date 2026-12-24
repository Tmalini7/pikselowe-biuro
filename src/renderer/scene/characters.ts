// Procedural 16x22 pixel characters. Every agent has its own look.
export type HairStyle = 'short' | 'long' | 'bun' | 'curly' | 'spiky' | 'bald' | 'side' | 'ponytail';
export type Accessory = 'none' | 'glasses' | 'headphones' | 'cap' | 'beard' | 'tie' | 'beret' | 'headset' | 'mustache';

export interface Look {
  skin: string;
  hair: string;
  style: HairStyle;
  shirt: string;
  accessory: Accessory;
  extra: string;
}

const LOOKS: Record<string, Look> = {
  orchestrator: { skin: '#f0c29a', hair: '#8d8a99', style: 'side', shirt: '#6c4bb5', accessory: 'tie', extra: '#ffc15a' },
  'prompt-engineer': { skin: '#f6d0b1', hair: '#c2487a', style: 'bun', shirt: '#2f8f9d', accessory: 'glasses', extra: '#2a2140' },
  researcher: { skin: '#c98f68', hair: '#2e2033', style: 'curly', shirt: '#3f6fc4', accessory: 'glasses', extra: '#f4e9d8' },
  'frontend-designer': { skin: '#f2c6a0', hair: '#e8663d', style: 'long', shirt: '#e76fa4', accessory: 'beret', extra: '#3b2a63' },
  'software-engineer': { skin: '#e8b48c', hair: '#4a3426', style: 'short', shirt: '#3d9463', accessory: 'beard', extra: '#4a3426' },
  'qa-debugger': { skin: '#a8714f', hair: '#1c1620', style: 'spiky', shirt: '#c94b4b', accessory: 'none', extra: '#ffffff' },
  'game-dev': { skin: '#f4cbab', hair: '#3a2b6b', style: 'ponytail', shirt: '#e8892f', accessory: 'headset', extra: '#1b1730' },
  'video-producer': { skin: '#dba27c', hair: '#5a3a22', style: 'short', shirt: '#d9b23c', accessory: 'cap', extra: '#2d3a55' },
  'music-producer': { skin: '#8d5a40', hair: '#15101c', style: 'curly', shirt: '#2aa6b5', accessory: 'headphones', extra: '#ffd86b' },
  marketer: { skin: '#f7d3b5', hair: '#e2b654', style: 'long', shirt: '#b8438f', accessory: 'none', extra: '#ffffff' },
  'shopify-operator': { skin: '#d79b75', hair: '#6b2f2a', style: 'ponytail', shirt: '#6aa84f', accessory: 'cap', extra: '#356b2e' },
  'sales-prospector': { skin: '#eebd96', hair: '#b5652f', style: 'side', shirt: '#d8704a', accessory: 'mustache', extra: '#8a4a24' },
  'legal-advisor': { skin: '#efc4a2', hair: '#cfcbd8', style: 'bald', shirt: '#37425f', accessory: 'tie', extra: '#c0433f' },
};

export function lookFor(agentId: string): Look {
  const known = LOOKS[agentId];
  if (known) return known;
  let hash = 0;
  for (const c of agentId) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  const shirts = ['#5b8a72', '#8a5b8a', '#5b6f8a', '#a06a4a'];
  const styles: HairStyle[] = ['short', 'long', 'curly', 'bun'];
  return { skin: '#e8b48c', hair: '#3b2a2a', style: styles[hash % 4]!, shirt: shirts[(hash >> 3) % 4]!, accessory: 'none', extra: '#fff' };
}

const OUTLINE = '#1a1428';
const PANTS = '#2c2744';

export interface Pose {
  /** eyes closed for one frame */
  blink?: boolean;
  /** 0 or 1: typing hands, or walking legs */
  step?: number;
  walking?: boolean;
  typing?: boolean;
  holdingPaper?: boolean;
}

export function drawCharacter(ctx: CanvasRenderingContext2D, look: Look, x: number, y: number, pose: Pose = {}): void {
  const r = (color: string, dx: number, dy: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x + dx, y + dy, w, h);
  };
  const step = pose.step ?? 0;

  // hair behind the head
  if (look.style === 'long') r(look.hair, 2, 3, 12, 11);
  if (look.style === 'ponytail') r(look.hair, 12, 4, 3, 9);

  // legs
  if (pose.walking) {
    r(PANTS, 4, 18, 3, step ? 3 : 4);
    r(PANTS, 9, 18, 3, step ? 4 : 3);
    r(OUTLINE, 4, step ? 21 : 22, 3, 1);
    r(OUTLINE, 9, step ? 22 : 21, 3, 1);
  } else {
    r(PANTS, 4, 18, 3, 4);
    r(PANTS, 9, 18, 3, 4);
  }
  // torso and arms
  r(OUTLINE, 2, 11, 12, 8);
  r(look.shirt, 3, 11, 10, 7);
  r(look.shirt, 1, 12, 2, 4);
  r(look.shirt, 13, 12, 2, 4);
  const left = pose.typing && step ? 1 : 0;
  const right = pose.typing && !step ? 1 : 0;
  r(look.skin, 1, 16 - left, 2, 2);
  r(look.skin, 13, 16 - right, 2, 2);
  r('#00000026', 3, 17, 10, 1);

  // head
  r(OUTLINE, 3, 2, 10, 10);
  r(look.skin, 4, 2, 8, 9);
  r(look.skin, 6, 11, 4, 1);

  // hair on top
  switch (look.style) {
    case 'short': r(look.hair, 4, 1, 8, 3); r(look.hair, 3, 2, 1, 4); r(look.hair, 12, 2, 1, 4); break;
    case 'long': r(look.hair, 4, 1, 8, 3); r(look.hair, 3, 2, 2, 7); r(look.hair, 11, 2, 2, 7); break;
    case 'bun': r(look.hair, 6, -2, 4, 3); r(look.hair, 4, 1, 8, 3); r(look.hair, 3, 2, 1, 5); r(look.hair, 12, 2, 1, 5); break;
    case 'curly':
      r(look.hair, 3, 1, 10, 3);
      for (let i = 0; i < 5; i++) r(look.hair, 3 + i * 2, 0, 1, 1);
      r(look.hair, 2, 2, 2, 5); r(look.hair, 12, 2, 2, 5); break;
    case 'spiky':
      r(look.hair, 4, 1, 8, 3);
      for (let i = 0; i < 4; i++) r(look.hair, 4 + i * 2, -1, 1, 2);
      break;
    case 'side': r(look.hair, 4, 1, 8, 2); r(look.hair, 3, 2, 3, 3); r(look.hair, 12, 2, 1, 4); break;
    case 'ponytail': r(look.hair, 4, 1, 8, 3); r(look.hair, 3, 2, 1, 4); break;
    case 'bald': r(look.hair, 3, 4, 1, 4); r(look.hair, 12, 4, 1, 4); r('#ffffff66', 6, 3, 2, 1); break;
  }

  // face
  if (pose.blink) { r('#00000066', 5, 7, 2, 1); r('#00000066', 9, 7, 2, 1); }
  else { r(OUTLINE, 6, 6, 1, 2); r(OUTLINE, 9, 6, 1, 2); }
  r('#d9716d99', 4, 8, 1, 1); r('#d9716d99', 11, 8, 1, 1);
  r('#7a3b3b', 7, 9, 2, 1);

  switch (look.accessory) {
    case 'glasses':
      for (const gx of [4, 9]) { r(look.extra, gx, 5, 3, 1); r(look.extra, gx, 8, 3, 1); r(look.extra, gx, 6, 1, 2); r(look.extra, gx + 2, 6, 1, 2); }
      r(look.extra, 7, 6, 2, 1); break;
    case 'headphones':
      r(look.extra, 3, 0, 10, 1); r(look.extra, 2, 1, 1, 4); r(look.extra, 13, 1, 1, 4);
      r(look.extra, 1, 5, 3, 4); r(look.extra, 12, 5, 3, 4); break;
    case 'headset':
      r(look.extra, 3, 1, 10, 1); r(look.extra, 2, 5, 2, 4); r(look.extra, 3, 9, 1, 1); r(look.extra, 4, 10, 3, 1); break;
    case 'cap': r(look.extra, 3, 0, 10, 3); r(look.extra, 2, 3, 8, 1); r('#ffffff55', 7, 1, 2, 1); break;
    case 'beret': r(look.extra, 2, 1, 11, 2); r(look.extra, 4, 0, 8, 1); r(look.extra, 8, -1, 1, 1); break;
    case 'beard': r(look.extra, 4, 9, 8, 3); r(look.extra, 4, 8, 1, 1); r(look.extra, 11, 8, 1, 1); r('#e79a8f', 7, 9, 2, 1); break;
    case 'mustache': r(look.extra, 5, 9, 6, 1); break;
    case 'tie': r('#f4f1fa', 5, 12, 6, 2); r(look.extra, 7, 12, 2, 5); break;
    case 'none': break;
  }

  if (pose.holdingPaper) {
    r(OUTLINE, 10, 12, 8, 9);
    r('#fdf7e3', 11, 13, 6, 7);
    r('#8b86a0', 12, 15, 4, 1); r('#8b86a0', 12, 17, 4, 1);
  }
}

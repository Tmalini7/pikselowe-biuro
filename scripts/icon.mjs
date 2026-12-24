// Draws assets/icon.ico: a pixel-art agent at a desk, in the colors of the office.
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

const SIZE = 16;
const colors = {
  '.': [0, 0, 0, 0], b: '#171427', w: '#8fc7e8', f: '#fdf7ff', h: '#5a3420',
  s: '#f0b98d', e: '#171427', t: '#7fe0b4', d: '#c98a4b', k: '#8a5a34', a: '#ffc857',
};
const art = [
  '.bbbbbbbbbbbbbb.',
  'bbbbbbbbbbbbbbbb',
  'bbffffffbbbbbbbb',
  'bbfwwfwfbbbbaabb',
  'bbfwwfwfbbbbaabb',
  'bbffffffbbbbbbbb',
  'bbbbbhhhhhhbbbbb',
  'bbbbbhhhhhhbbbbb',
  'bbbbbsessesbbbbb',
  'bbbbbssssssbbbbb',
  'bbbbttttttttbbbb',
  'bbbbttttttttbbbb',
  'bddddddddddddddb',
  'bkkkkkkkkkkkkkkb',
  'bbkkbbbbbbbbkkbb',
  '.bbbbbbbbbbbbbb.',
];

const rgba = (c) => (Array.isArray(c) ? c : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).concat(255));

function png(size) {
  const scale = size / SIZE;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      raw.set(rgba(colors[art[Math.floor(y / scale)][Math.floor(x / scale)]]), y * (size * 4 + 1) + 1 + x * 4);
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6], 8); // 8 bits per channel, RGBA
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const sizes = [16, 32, 48, 64, 128, 256];
const images = sizes.map(png);
const directory = Buffer.alloc(6 + 16 * sizes.length);
directory.writeUInt16LE(1, 2);
directory.writeUInt16LE(sizes.length, 4);
let offset = directory.length;
sizes.forEach((size, i) => {
  const at = 6 + 16 * i;
  directory.set([size % 256, size % 256], at);
  directory.writeUInt16LE(1, at + 4);
  directory.writeUInt16LE(32, at + 6);
  directory.writeUInt32LE(images[i].length, at + 8);
  directory.writeUInt32LE(offset, at + 12);
  offset += images[i].length;
});
mkdirSync('assets', { recursive: true });
writeFileSync('assets/icon.ico', Buffer.concat([directory, ...images]));

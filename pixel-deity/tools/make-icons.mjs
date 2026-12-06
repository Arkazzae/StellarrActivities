/**
 * Builds the activity icon: a 16×16 pixel emblem (island, oak, sun over the
 * deep ocean) upscaled eight times with nearest sampling into icon.png.
 * Pure Node — zlib deflate plus a hand-rolled PNG chunk writer, no image
 * dependencies in the toolchain.
 */

import { deflateSync } from "node:zlib";
import { writeFile } from "node:fs/promises";

const PALETTE = {
  W: [0x19, 0x49, 0x8f], // deep ocean
  w: [0x24, 0x6d, 0xc2], // close ocean
  S: [0xf5, 0xda, 0x8c], // sand
  G: [0x64, 0xb5, 0x3e], // grass
  g: [0x58, 0xa3, 0x34], // grass shade
  T: [0x87, 0x51, 0x2c], // trunk
  D: [0x28, 0x6e, 0x21], // leaf shade
  L: [0x7a, 0xd4, 0x42], // leaf light
  Y: [0xfd, 0xe0, 0x47], // sun
  O: [0xf5, 0x9e, 0x0b], // sun rim
};

const MAP = [
  "WWWWWWWWWWWWOOWW",
  "WWWWWWWWWWWOYYOW",
  "WWWWWWWWWWWOYYOW",
  "WWWWWWWWWWWWOOOW",
  "WWWWWWDDDDDDWWWW",
  "WWWWWDLLLLLLDWWW",
  "WWWWDLLLLLLLLDWW",
  "WWWWWDLLLLLLDWWW",
  "WWWWWWWTTWWWWWWW",
  "WWWSSSSTTSSSSWWW",
  "WWSSGGGGGGGGSSWW",
  "WSSGgGGGGGGgGSSW",
  "WSSGGGGGGGGGGSSW",
  "WWSSSGgGGgGSSSWW",
  "WWWSSSSSSSSSSWWW",
  "wwWWwwWWwwWWwwWw",
];

const SIZE = 16;
const SCALE = 8;
const OUT = SIZE * SCALE;

const raw = Buffer.alloc((OUT * 4 + 1) * OUT);
for (let y = 0; y < OUT; y++) {
  raw[y * (OUT * 4 + 1)] = 0; // filter: none
  for (let x = 0; x < OUT; x++) {
    const ch = MAP[(y / SCALE) | 0][(x / SCALE) | 0] ?? "W";
    const [r, g, b] = PALETTE[ch] ?? PALETTE.W;
    const o = y * (OUT * 4 + 1) + 1 + x * 4;
    raw[o] = r;
    raw[o + 1] = g;
    raw[o + 2] = b;
    raw[o + 3] = 255;
  }
}

const crcTable = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(OUT, 0);
ihdr.writeUInt32BE(OUT, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

await writeFile(new URL("../icon.png", import.meta.url), png);
console.log(`icon.png ${OUT}×${OUT}`);
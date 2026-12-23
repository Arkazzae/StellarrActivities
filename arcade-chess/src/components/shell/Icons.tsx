/**
 * The interface's single-colour icons, drawn on a small pixel grid like everything else in the
 * arcade: "#" is a filled pixel. They take the text colour and stay sharp at any size.
 */

import { useMemo } from "react";

type P = { size?: number; className?: string };

/** One path for a bitmap: a rectangle per run of filled pixels. */
function trace(rows: readonly string[]): string {
  const runs: string[] = [];
  rows.forEach((row, y) => {
    for (const run of row.matchAll(/#+/g)) runs.push(`M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`);
  });
  return runs.join("");
}

export function PixelIcon({ rows, size = 22, className, mirror = false }: P & { rows: readonly string[]; mirror?: boolean }) {
  const path = useMemo(() => trace(rows), [rows]);
  const width = rows[0].length;
  const side = Math.max(width, rows.length);
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox={`${(width - side) / 2} ${(rows.length - side) / 2} ${side} ${side}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      style={mirror ? { transform: "scaleX(-1)" } : undefined}
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}

const FLAG = [
  "##.........",
  "#########..",
  "##########.",
  "###########",
  "##########.",
  "#########..",
  "##.........",
  "##.........",
  "##.........",
  "##.........",
  "##.........",
];
const UNDO = [
  "...#.......",
  "..##.......",
  ".########..",
  "##########.",
  ".###....##.",
  "..##.....##",
  "...#.....##",
  ".........##",
  "........##.",
  "..#######..",
  "..######...",
];
const BULB = [
  "...#####...",
  "..#######..",
  ".####..###.",
  ".#####..##.",
  ".######.##.",
  ".#########.",
  "..#######..",
  "..#######..",
  "...#####...",
  "...........",
  "...#####...",
  "...#####...",
  "....###....",
];
const DOWNLOAD = [
  "....###....",
  "....###....",
  "....###....",
  ".#########.",
  "..#######..",
  "...#####...",
  "....###....",
  ".....#.....",
  "##.......##",
  "##.......##",
  "###########",
];
const GEAR = [
  ".....###.....",
  "..#..###..#..",
  ".###########.",
  "..#########..",
  "..###...###..",
  "####.....####",
  "####.....####",
  "####.....####",
  "..###...###..",
  "..#########..",
  ".###########.",
  "..#..###..#..",
  ".....###.....",
];
const FLIP = [
  "..##....##..",
  ".####...##..",
  "######..##..",
  "..##....##..",
  "..##....##..",
  "..##....##..",
  "..##....##..",
  "..##....##..",
  "..##..######",
  "..##...####.",
  "..##....##..",
];
const HALF = [
  ".##......#.",
  "###.....#..",
  ".##....#...",
  ".##...#....",
  "####.#.###.",
  "....#....##",
  "...#...###.",
  "..#...##...",
  ".#....#####",
];
const CHEVRON = [
  ".....##",
  "....###",
  "...###.",
  "..###..",
  ".###...",
  "###....",
  ".###...",
  "..###..",
  "...###.",
  "....###",
  ".....##",
];
const TO_START = [
  "##.....##",
  "##....###",
  "##...###.",
  "##..###..",
  "##.###...",
  "##.##....",
  "##.###...",
  "##..###..",
  "##...###.",
  "##....###",
  "##.....##",
];
const PLAY = [
  "##.......",
  "####.....",
  "######...",
  "########.",
  "#########",
  "########.",
  "######...",
  "####.....",
  "##.......",
];
const PAUSE = Array.from({ length: 9 }, () => ".###.###.");
const SWAP = [
  "...#.......",
  "..##.......",
  ".#########.",
  "..##.......",
  "...#.......",
  "...........",
  ".......#...",
  ".......##..",
  ".#########.",
  ".......##..",
  ".......#...",
];
const CLOSE = [
  "##.....##",
  "###...###",
  ".###.###.",
  "..#####..",
  "...###...",
  "..#####..",
  ".###.###.",
  "###...###",
  "##.....##",
];
const CHECK = [
  ".........##",
  "........###",
  ".......###.",
  "##....###..",
  "###..###...",
  ".######....",
  "..####.....",
  "...##......",
];
const EYE = [
  "....#####....",
  "..##.....##..",
  ".#...###...#.",
  "#...#####...#",
  ".#...###...#.",
  "..##.....##..",
  "....#####....",
];

export const IconFlag = (props: P) => <PixelIcon rows={FLAG} {...props} />;
export const IconUndo = (props: P) => <PixelIcon rows={UNDO} {...props} />;
export const IconBulb = (props: P) => <PixelIcon rows={BULB} {...props} />;
export const IconDownload = (props: P) => <PixelIcon rows={DOWNLOAD} {...props} />;
export const IconGear = (props: P) => <PixelIcon rows={GEAR} {...props} />;
export const IconFlip = (props: P) => <PixelIcon rows={FLIP} {...props} />;
/** A draw: "½". */
export const IconDraw = (props: P) => <PixelIcon rows={HALF} {...props} />;
export const IconPlay = (props: P) => <PixelIcon rows={PLAY} size={16} {...props} />;
export const IconPause = (props: P) => <PixelIcon rows={PAUSE} size={16} {...props} />;
export const IconSwap = (props: P) => <PixelIcon rows={SWAP} {...props} />;
export const IconClose = (props: P) => <PixelIcon rows={CLOSE} size={16} {...props} />;
export const IconCheck = (props: P) => <PixelIcon rows={CHECK} size={14} {...props} />;
export const IconEye = (props: P) => <PixelIcon rows={EYE} {...props} />;

export function IconChevron({ dir = "left", size = 16, className }: P & { dir?: "left" | "right" | "first" | "last" }) {
  return <PixelIcon rows={dir === "left" || dir === "right" ? CHEVRON : TO_START} size={size} className={className} mirror={dir === "right" || dir === "last"} />;
}

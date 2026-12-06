/**
 * Tank paint palettes: one per player camo and one per faction archetype.
 * The sprite baker turns these seven-slot palettes into the 16px hull and
 * turret art; nothing here depends on the DOM, so tests can bake too.
 */

import type { EnemyArchetype, TankPaintId } from "../game/types.ts";

export interface TankPalette {
  bodyDark: string;
  bodyMid: string;
  bodyLight: string;
  turretTop: string;
  accent: string;
  treadDark: string;
  treadLink: string;
}

export const PLAYER_PAINT_PALETTES: Record<TankPaintId, TankPalette> = {
  desert: {
    bodyDark: "#92400e",
    bodyMid: "#d97706",
    bodyLight: "#fbbf24",
    turretTop: "#f59e0b",
    accent: "#fef08a",
    treadDark: "#1c1917",
    treadLink: "#57534e",
  },
  arctic: {
    bodyDark: "#334155",
    bodyMid: "#64748b",
    bodyLight: "#cbd5e1",
    turretTop: "#94a3b8",
    accent: "#38bdf8",
    treadDark: "#0f172a",
    treadLink: "#475569",
  },
  forest: {
    bodyDark: "#14532d",
    bodyMid: "#15803d",
    bodyLight: "#4ade80",
    turretTop: "#16a34a",
    accent: "#bef264",
    treadDark: "#18181b",
    treadLink: "#52525b",
  },
  crimson: {
    bodyDark: "#7f1d1d",
    bodyMid: "#b91c1c",
    bodyLight: "#f87171",
    turretTop: "#dc2626",
    accent: "#fbbf24",
    treadDark: "#18181b",
    treadLink: "#52525b",
  },
  obsidian: {
    bodyDark: "#0f172a",
    bodyMid: "#1e293b",
    bodyLight: "#475569",
    turretTop: "#334155",
    accent: "#f59e0b",
    treadDark: "#090b0f",
    treadLink: "#334155",
  },
  cobalt: {
    bodyDark: "#1e3a8a",
    bodyMid: "#1d4ed8",
    bodyLight: "#60a5fa",
    turretTop: "#2563eb",
    accent: "#7dd3fc",
    treadDark: "#0f172a",
    treadLink: "#475569",
  },
};

const ALLY_PALETTES: Record<EnemyArchetype, TankPalette> = {
  scout: {
    bodyDark: "#1e3a5f",
    bodyMid: "#2563eb",
    bodyLight: "#60a5fa",
    turretTop: "#3b82f6",
    accent: "#bae6fd",
    treadDark: "#0f172a",
    treadLink: "#475569",
  },
  bruiser: {
    bodyDark: "#172554",
    bodyMid: "#1d4ed8",
    bodyLight: "#93c5fd",
    turretTop: "#2563eb",
    accent: "#e0f2fe",
    treadDark: "#0f172a",
    treadLink: "#475569",
  },
  mortar: {
    bodyDark: "#164e63",
    bodyMid: "#0e7490",
    bodyLight: "#22d3ee",
    turretTop: "#06b6d4",
    accent: "#cffafe",
    treadDark: "#0f172a",
    treadLink: "#475569",
  },
  vanguard: {
    bodyDark: "#1e3a8a",
    bodyMid: "#3b82f6",
    bodyLight: "#38bdf8",
    turretTop: "#0ea5e9",
    accent: "#fde047",
    treadDark: "#0f172a",
    treadLink: "#64748b",
  },
};

export type UnitFaction = "blue" | "red" | "green" | "violet";

export const FACTION_UNIT_PALETTES: Record<UnitFaction, Record<EnemyArchetype, TankPalette>> = {
  blue: ALLY_PALETTES,
  red: {
    scout: {
      bodyDark: "#7f1d1d",
      bodyMid: "#dc2626",
      bodyLight: "#f87171",
      turretTop: "#ef4444",
      accent: "#fecaca",
      treadDark: "#18181b",
      treadLink: "#52525b",
    },
    bruiser: {
      bodyDark: "#450a0a",
      bodyMid: "#991b1b",
      bodyLight: "#ef4444",
      turretTop: "#b91c1c",
      accent: "#fca5a5",
      treadDark: "#111827",
      treadLink: "#4b5563",
    },
    mortar: {
      bodyDark: "#7c2d12",
      bodyMid: "#c2410c",
      bodyLight: "#fb923c",
      turretTop: "#ea580c",
      accent: "#fed7aa",
      treadDark: "#18181b",
      treadLink: "#52525b",
    },
    vanguard: {
      bodyDark: "#4c0519",
      bodyMid: "#be123c",
      bodyLight: "#fb7185",
      turretTop: "#e11d48",
      accent: "#fde047",
      treadDark: "#0f172a",
      treadLink: "#64748b",
    },
  },
  green: {
    scout: {
      bodyDark: "#14532d",
      bodyMid: "#16a34a",
      bodyLight: "#4ade80",
      turretTop: "#22c55e",
      accent: "#dcfce7",
      treadDark: "#18181b",
      treadLink: "#52525b",
    },
    bruiser: {
      bodyDark: "#052e16",
      bodyMid: "#15803d",
      bodyLight: "#22c55e",
      turretTop: "#166534",
      accent: "#86efac",
      treadDark: "#0f172a",
      treadLink: "#475569",
    },
    mortar: {
      bodyDark: "#365314",
      bodyMid: "#65a30d",
      bodyLight: "#a3e635",
      turretTop: "#84cc16",
      accent: "#ecfccb",
      treadDark: "#18181b",
      treadLink: "#52525b",
    },
    vanguard: {
      bodyDark: "#064e3b",
      bodyMid: "#059669",
      bodyLight: "#34d399",
      turretTop: "#10b981",
      accent: "#fde047",
      treadDark: "#0f172a",
      treadLink: "#64748b",
    },
  },
  violet: {
    scout: {
      bodyDark: "#4c1d95",
      bodyMid: "#7c3aed",
      bodyLight: "#c084fc",
      turretTop: "#9333ea",
      accent: "#f3e8ff",
      treadDark: "#18181b",
      treadLink: "#52525b",
    },
    bruiser: {
      bodyDark: "#2e1065",
      bodyMid: "#6b21a8",
      bodyLight: "#a855f7",
      turretTop: "#7e22ce",
      accent: "#e9d5ff",
      treadDark: "#111827",
      treadLink: "#4b5563",
    },
    mortar: {
      bodyDark: "#701a75",
      bodyMid: "#a21caf",
      bodyLight: "#e879f9",
      turretTop: "#c026d3",
      accent: "#fae8ff",
      treadDark: "#18181b",
      treadLink: "#52525b",
    },
    vanguard: {
      bodyDark: "#3b0764",
      bodyMid: "#9333ea",
      bodyLight: "#d8b4fe",
      turretTop: "#a855f7",
      accent: "#fde047",
      treadDark: "#0f172a",
      treadLink: "#64748b",
    },
  },
};

/** Stable ids used as sprite-cache keys for every palette in the game. */
export function paletteId(paint: TankPaintId): string {
  return `p:${paint}`;
}

export function factionPaletteId(faction: UnitFaction, archetype: EnemyArchetype): string {
  return `f:${faction}:${archetype}`;
}

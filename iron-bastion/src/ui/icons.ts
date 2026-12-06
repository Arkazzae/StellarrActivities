/**
 * The HUD's SVG iconography, ported one-for-one from the original React
 * icons: the title lockup, armor pips, power-up glyphs, utility buttons and
 * the weather readout. Markup strings only — the UI inlines them.
 */

import type { PowerUpType, WeatherType } from "../game/types.ts";

export function titleLockupSvg(): string {
  return `<svg viewBox="0 0 460 128" role="img" aria-label="Iron Bastion">
  <path d="M8 22 L38 6 L452 6 L440 24 L44 24 L18 36 Z" fill="#1e2430" stroke="#0b0e13" stroke-width="2.5"/>
  <polygon points="14,18 28,10 38,10 24,18" fill="#f59e0b"/>
  <polygon points="34,18 48,10 58,10 44,18" fill="#f59e0b"/>
  <polygon points="54,18 68,10 78,10 64,18" fill="#d97706"/>
  <g transform="translate(8, 42)">
    <rect x="2" y="8" width="52" height="44" rx="3" fill="#141820" stroke="#f59e0b" stroke-width="2.5"/>
    <rect x="8" y="16" width="8" height="28" fill="#475569"/>
    <rect x="40" y="16" width="8" height="28" fill="#475569"/>
    <rect x="15" y="20" width="26" height="22" fill="#d97706"/>
    <rect x="19" y="23" width="18" height="14" fill="#fbbf24"/>
    <rect x="25" y="2" width="6" height="22" fill="#fde047" stroke="#0b0e13" stroke-width="1.5"/>
  </g>
  <text x="76" y="78" fill="#f8fafc" stroke="#0b0e13" stroke-width="6" paint-order="stroke fill"
    font-family="'Barlow Condensed', sans-serif" font-weight="800" font-size="64" letter-spacing="3">IRON BASTION</text>
  <path d="M76 92 L434 92 L424 100 L76 100 Z" fill="#f59e0b" stroke="#0b0e13" stroke-width="2"/>
  <rect x="76" y="106" width="142" height="4" fill="#94a3b8" opacity="0.65"/>
  <rect x="226" y="106" width="44" height="4" fill="#f59e0b" opacity="0.85"/>
</svg>`;
}

export function armorPipSvg(state: "full" | "shield" | "empty"): string {
  const fill = state === "shield" ? "#34d399" : state === "full" ? "#f59e0b" : "#1e293b";
  const topHighlight =
    state === "shield" ? "#a7f3d0" : state === "full" ? "#fde68a" : "#334155";
  const cross =
    state === "empty" ? '<path d="M8 10 L16 16 M16 10 L8 16" stroke="#475569" stroke-width="1.5"/>' : "";
  return `<svg viewBox="0 0 24 24" class="ib-pip" aria-hidden="true">
  <path d="M4 5 L20 5 L22 9 L20 19 L4 19 L2 9 Z" fill="#090c11" stroke="#090c11" stroke-width="2"/>
  <path d="M5 6.5 L19 6.5 L20.5 9.5 L19 17.5 L5 17.5 L3.5 9.5 Z" fill="${fill}"/>
  <path d="M5.5 7 L18.5 7 L19.5 9.5 L4.5 9.5 Z" fill="${topHighlight}" opacity="${state === "empty" ? 0.35 : 0.9}"/>
  ${cross}
</svg>`;
}

export function powerUpIconSvg(type: PowerUpType): string {
  switch (type) {
    case "overdrive":
      return `<svg viewBox="0 0 24 24" class="ib-icon" aria-hidden="true">
        <rect x="5" y="4" width="4" height="14" fill="#fde047" stroke="#090c11" stroke-width="1.5"/>
        <rect x="15" y="4" width="4" height="14" fill="#fde047" stroke="#090c11" stroke-width="1.5"/>
        <rect x="3" y="14" width="18" height="5" fill="#f59e0b" stroke="#090c11" stroke-width="1.5"/>
      </svg>`;
    case "piercer":
      return `<svg viewBox="0 0 24 24" class="ib-icon" aria-hidden="true">
        <polygon points="12,2 20,12 15,12 15,21 9,21 9,12 4,12" fill="#38bdf8" stroke="#090c11" stroke-width="1.5"/>
      </svg>`;
    case "repair":
      return `<svg viewBox="0 0 24 24" class="ib-icon" aria-hidden="true">
        <path d="M9 4 H15 V9 H20 V15 H15 V20 H9 V15 H4 V9 H9 Z" fill="#34d399" stroke="#090c11" stroke-width="1.5"/>
      </svg>`;
    case "shield":
      return `<svg viewBox="0 0 24 24" class="ib-icon" aria-hidden="true">
        <path d="M12 2 L20 5.5 V12 C20 16.8 16.4 20.4 12 22 C7.6 20.4 4 16.8 4 12 V5.5 Z" fill="#22d3ee" stroke="#090c11" stroke-width="1.5"/>
      </svg>`;
    case "artillery":
      return `<svg viewBox="0 0 24 24" class="ib-icon" aria-hidden="true">
        <polygon points="12,2 15,8 21,9 16.5,14 18,21 12,17.5 6,21 7.5,14 3,9 9,8" fill="#fb923c" stroke="#090c11" stroke-width="1.5"/>
      </svg>`;
    case "turbo":
      return `<svg viewBox="0 0 24 24" class="ib-icon" aria-hidden="true">
        <polygon points="4,5 12,12 4,19 8,19 16,12 8,5" fill="#fbbf24" stroke="#090c11" stroke-width="1.2"/>
        <polygon points="11,5 19,12 11,19 15,19 22,12 15,5" fill="#fde047" stroke="#090c11" stroke-width="1.2"/>
      </svg>`;
    case "aim_optics":
      return `<svg viewBox="0 0 24 24" class="ib-icon" aria-hidden="true">
        <circle cx="12" cy="12" r="7" fill="none" stroke="#fb7185" stroke-width="2"/>
        <path d="M12 2 V7 M12 17 V22 M2 12 H7 M17 12 H22" stroke="#fda4af" stroke-width="2"/>
        <rect x="10.5" y="10.5" width="3" height="3" fill="#fef08a"/>
      </svg>`;
    case "enemy_tracker":
      return `<svg viewBox="0 0 24 24" class="ib-icon" aria-hidden="true">
        <polygon points="21,12 5,4 9,12 5,20" fill="#34d399" stroke="#090c11" stroke-width="1.5"/>
        <rect x="10" y="10.5" width="3" height="3" fill="#fef08a"/>
      </svg>`;
    case "emp":
      return `<svg viewBox="0 0 24 24" class="ib-icon" aria-hidden="true">
        <polygon points="14,2 5,13 11,13 10,22 19,11 13,11" fill="#a78bfa" stroke="#090c11" stroke-width="1.5"/>
      </svg>`;
  }
}

export function muteIconSvg(muted: boolean): string {
  const cross = muted
    ? '<path d="M16 9 L21 15 M21 9 L16 15" stroke="#ef4444" stroke-width="2.2" stroke-linecap="square"/>'
    : `<path d="M16 9 C17.8 10.5 17.8 13.5 16 15" stroke="currentColor" stroke-width="2" fill="none"/>
       <path d="M18.8 6.5 C21.8 9.2 21.8 14.8 18.8 17.5" stroke="currentColor" stroke-width="2" fill="none"/>`;
  return `<svg viewBox="0 0 24 24" class="ib-icon" aria-hidden="true">
    <path d="M4 9 H8 L13 5 V19 L8 15 H4 Z" fill="currentColor"/>
    ${cross}
  </svg>`;
}

export function pauseIconSvg(): string {
  return `<svg viewBox="0 0 24 24" class="ib-icon" aria-hidden="true">
    <rect x="6" y="4" width="4.5" height="16" fill="currentColor"/>
    <rect x="13.5" y="4" width="4.5" height="16" fill="currentColor"/>
  </svg>`;
}

export function restartIconSvg(): string {
  return `<svg viewBox="0 0 24 24" class="ib-icon" aria-hidden="true">
    <path d="M5 12 A7 7 0 1 1 7.2 17.1" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square"/>
    <polygon points="3,8 9,8 5,13" fill="currentColor"/>
  </svg>`;
}

export function weatherIconSvg(type: WeatherType): string {
  switch (type) {
    case "clear":
      return `<svg viewBox="0 0 24 24" class="ib-icon" aria-hidden="true">
        <circle cx="12" cy="12" r="5" fill="#fbbf24" stroke="#090c11" stroke-width="1.5"/>
        <path d="M12 2 V5 M12 19 V22 M2 12 H5 M19 12 H22 M5 5 L7.2 7.2 M16.8 16.8 L19 19 M19 5 L16.8 7.2 M7.2 16.8 L5 19" stroke="#fde047" stroke-width="2" stroke-linecap="square"/>
      </svg>`;
    case "light_rain":
      return `<svg viewBox="0 0 24 24" class="ib-icon" aria-hidden="true">
        <path d="M6 14 H18 A4 4 0 0 0 18 6.5 A5.5 5.5 0 0 0 7.4 5.5 A3.8 3.8 0 0 0 6 14 Z" fill="#64748b" stroke="#090c11" stroke-width="1.4"/>
        <path d="M8 16 L6.5 21 M13 16 L11.5 21 M18 16 L16.5 21" stroke="#38bdf8" stroke-width="2" stroke-linecap="square"/>
      </svg>`;
    case "dense_fog":
      return `<svg viewBox="0 0 24 24" class="ib-icon" aria-hidden="true">
        <rect x="3" y="5" width="14" height="3" fill="#cbd5e1" stroke="#090c11" stroke-width="1"/>
        <rect x="6" y="10.5" width="15" height="3" fill="#94a3b8" stroke="#090c11" stroke-width="1"/>
        <rect x="3" y="16" width="16" height="3" fill="#cbd5e1" stroke="#090c11" stroke-width="1"/>
      </svg>`;
    case "storm":
      return `<svg viewBox="0 0 24 24" class="ib-icon" aria-hidden="true">
        <path d="M5.5 13 H18.5 A3.8 3.8 0 0 0 18.5 5.8 A5.2 5.2 0 0 0 8.4 5 A3.6 3.6 0 0 0 5.5 13 Z" fill="#475569" stroke="#090c11" stroke-width="1.4"/>
        <polygon points="13,12 9,18 12,18 10.5,23 16,16 12.8,16" fill="#fbbf24" stroke="#090c11" stroke-width="1"/>
        <path d="M6.5 15.5 L5.5 19.5 M18 15.5 L17 19.5" stroke="#60a5fa" stroke-width="1.8" stroke-linecap="square"/>
      </svg>`;
  }
}

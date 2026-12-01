"use strict";

/**
 * Scenario (Group) styling: each Group value gets a shade and/or a pattern on top of the
 * Stack series colour, so bars in a cluster (e.g. Budget / Actual / Forecast) look distinct.
 * Pure functions only, so they can be unit tested without a DOM.
 */

export type GroupStyleMode = "both" | "shades" | "patterns" | "off";
export type PatternType = "solid" | "diagonal" | "crosshatch" | "dots" | "horizontal" | "outline";
export type ShadeDirection = "auto" | "none" | "lighter" | "darker";

export const PATTERN_TYPES: PatternType[] = ["solid", "diagonal", "crosshatch", "dots", "horizontal", "outline"];

export const DEFAULT_PATTERN_SIZE = 8;
export const MIN_PATTERN_SIZE = 4;
export const MAX_PATTERN_SIZE = 32;

export interface GroupStyle {
    pattern: PatternType;
    /** Signed shade in percent: positive mixes towards white (lighter), negative towards black (darker). */
    shade: number;
    /** Pattern tile size in pixels. */
    patternSize: number;
}

export interface GroupStyleOverride {
    /** "auto" or a pattern type. */
    pattern?: string;
    /** "auto", "none", "lighter" or "darker". */
    shadeDirection?: string;
    /** Shade amount in percent (0-100). */
    shadeAmount?: number;
    /** Pattern tile size in pixels. */
    patternSize?: number;
    /** Older saved setting (lighten by n%), honoured when no shade direction is set. */
    lighten?: number;
}

const AUTO_SHADES = [0, 30, 50, 15, 40, 60];
const AUTO_PATTERNS: PatternType[] = ["solid", "diagonal", "crosshatch", "dots", "horizontal", "outline"];
/** Shades + patterns: alternate between a lighter solid and a full-colour pattern. */
const AUTO_BOTH: [PatternType, number][] = [
    ["solid", 0],
    ["solid", 35],
    ["diagonal", 0],
    ["solid", 60],
    ["crosshatch", 0],
    ["dots", 0],
    ["horizontal", 25],
    ["outline", 0]
];

export function autoStyle(index: number, mode: GroupStyleMode): GroupStyle {
    const i = Math.max(0, index);
    const style = (pattern: PatternType, shade: number): GroupStyle => ({ pattern, shade, patternSize: DEFAULT_PATTERN_SIZE });
    switch (mode) {
        case "shades":
            return style("solid", AUTO_SHADES[i % AUTO_SHADES.length]);
        case "patterns":
            return style(AUTO_PATTERNS[i % AUTO_PATTERNS.length], 0);
        case "both": {
            const [pattern, shade] = AUTO_BOTH[i % AUTO_BOTH.length];
            return style(pattern, shade);
        }
        default:
            return style("solid", 0);
    }
}

function isPattern(value: unknown): value is PatternType {
    return typeof value === "string" && (PATTERN_TYPES as string[]).indexOf(value) >= 0;
}

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
}

/** Automatic style for the group's position, with any per-scenario override on top. */
export function resolveGroupStyle(index: number, mode: GroupStyleMode, override?: GroupStyleOverride): GroupStyle {
    const style = autoStyle(index, mode);
    if (mode === "off" || !override) {
        return style;
    }
    if (isPattern(override.pattern)) {
        style.pattern = override.pattern;
    }
    const amount = typeof override.shadeAmount === "number" && override.shadeAmount >= 0
        ? clamp(override.shadeAmount, 0, 100) : undefined;
    switch (override.shadeDirection) {
        case "none":
            style.shade = 0;
            break;
        case "lighter":
            style.shade = amount !== undefined ? amount : Math.abs(style.shade) || 30;
            break;
        case "darker":
            style.shade = -(amount !== undefined ? amount : Math.abs(style.shade) || 30);
            break;
        default:
            if (amount !== undefined) {
                // Amount set without a direction: keep the automatic direction (lighter when automatic is unshaded).
                style.shade = style.shade < 0 ? -amount : amount;
            } else if (typeof override.lighten === "number" && override.lighten >= 0) {
                style.shade = clamp(override.lighten, 0, 100);
            }
    }
    if (typeof override.patternSize === "number" && override.patternSize > 0) {
        style.patternSize = clamp(Math.round(override.patternSize), MIN_PATTERN_SIZE, MAX_PATTERN_SIZE);
    }
    return style;
}

function parseHex(hex: string): [number, number, number] | null {
    let h = (hex || "").trim().replace(/^#/, "");
    if (h.length === 3) {
        h = h.split("").map(c => c + c).join("");
    }
    if (!/^[0-9a-fA-F]{6}$/.test(h)) {
        return null;
    }
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function mix(hex: string, target: number, pct: number): string {
    const rgb = parseHex(hex);
    if (!rgb) {
        return hex;
    }
    const t = clamp(pct, 0, 100) / 100;
    const out = rgb.map(c => Math.round(c + (target - c) * t));
    return "#" + out.map(c => c.toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** Mixes a #rrggbb colour towards white by pct (0 = unchanged, 100 = white). Non-hex input is returned as is. */
export function lighten(hex: string, pct: number): string {
    return mix(hex, 255, pct);
}

/** Mixes a #rrggbb colour towards black by pct (0 = unchanged, 100 = black). Non-hex input is returned as is. */
export function darken(hex: string, pct: number): string {
    return mix(hex, 0, pct);
}

/** Applies a signed shade: positive lightens, negative darkens. */
export function applyShade(hex: string, shade: number): string {
    return shade < 0 ? darken(hex, -shade) : lighten(hex, shade);
}

/** Deterministic, id-safe pattern id for a fill colour, pattern type and tile size. */
export function patternId(color: string, type: PatternType, size: number = DEFAULT_PATTERN_SIZE): string {
    return `gsb-p-${color.replace(/[^0-9a-zA-Z]/g, "")}-${type}-${Math.round(size)}`;
}

/**
 * Per-scenario settings are stored in numbered static "slots" (pattern1, shadeAmount1, ...) keyed by
 * scenario name, not as data-bound formatting. Data-bound values are only returned inside the query
 * result, which the Power BI Service drops at drilled levels; static properties always come back.
 */
export const MAX_SCENARIO_SLOTS = 12;

/** Reads the saved slot names (a JSON array of strings). Bad or empty input gives no slots. */
export function parseSlots(json: unknown): string[] {
    if (typeof json !== "string" || !json.trim()) {
        return [];
    }
    try {
        const parsed = JSON.parse(json);
        return Array.isArray(parsed) ? parsed.map(v => String(v)) : [];
    } catch {
        return [];
    }
}

/**
 * Gives every scenario a slot: saved names keep theirs, new names take the next free slot, and no name
 * is ever removed (a filtered-out scenario keeps its settings for when it returns). Names beyond `max`
 * get no slot and use automatic styles.
 */
export function assignSlots(saved: string[], scenarios: string[], max: number = MAX_SCENARIO_SLOTS): { slots: string[]; changed: boolean } {
    const slots = saved.slice(0, max);
    let changed = false;
    for (const name of scenarios) {
        if (slots.indexOf(name) < 0 && slots.length < max) {
            slots.push(name);
            changed = true;
        }
    }
    return { slots, changed };
}

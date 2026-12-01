"use strict";

/**
 * Scenario (Group) styling: each Group value gets a shade and/or a pattern on top of the
 * Stack series colour, so bars in a cluster (e.g. Budget / Actual / Forecast) look distinct.
 * Pure functions only, so they can be unit tested without a DOM.
 */

export type GroupStyleMode = "both" | "shades" | "patterns" | "off";
export type PatternType = "solid" | "diagonal" | "crosshatch" | "dots" | "horizontal" | "outline";

export const PATTERN_TYPES: PatternType[] = ["solid", "diagonal", "crosshatch", "dots", "horizontal", "outline"];

export interface GroupStyle {
    pattern: PatternType;
    /** Percentage (0-100) to mix the series colour towards white. */
    lighten: number;
}

export interface GroupStyleOverride {
    /** "auto" or a pattern type. */
    pattern?: string;
    /** Negative means automatic. */
    lighten?: number;
}

const AUTO_SHADES = [0, 30, 50, 15, 40, 60];
const AUTO_PATTERNS: PatternType[] = ["solid", "diagonal", "crosshatch", "dots", "horizontal", "outline"];
/** Shades + patterns: alternate between a lighter solid and a full-colour pattern. */
const AUTO_BOTH: GroupStyle[] = [
    { pattern: "solid", lighten: 0 },
    { pattern: "solid", lighten: 35 },
    { pattern: "diagonal", lighten: 0 },
    { pattern: "solid", lighten: 60 },
    { pattern: "crosshatch", lighten: 0 },
    { pattern: "dots", lighten: 0 },
    { pattern: "horizontal", lighten: 25 },
    { pattern: "outline", lighten: 0 }
];

export function autoStyle(index: number, mode: GroupStyleMode): GroupStyle {
    const i = Math.max(0, index);
    switch (mode) {
        case "shades":
            return { pattern: "solid", lighten: AUTO_SHADES[i % AUTO_SHADES.length] };
        case "patterns":
            return { pattern: AUTO_PATTERNS[i % AUTO_PATTERNS.length], lighten: 0 };
        case "both":
            return { ...AUTO_BOTH[i % AUTO_BOTH.length] };
        default:
            return { pattern: "solid", lighten: 0 };
    }
}

function isPattern(value: unknown): value is PatternType {
    return typeof value === "string" && (PATTERN_TYPES as string[]).indexOf(value) >= 0;
}

/** Automatic style for the group's position, with any per-scenario override on top. */
export function resolveGroupStyle(index: number, mode: GroupStyleMode, override?: GroupStyleOverride): GroupStyle {
    const style = autoStyle(index, mode);
    if (mode === "off") {
        return style;
    }
    if (override) {
        if (isPattern(override.pattern)) {
            style.pattern = override.pattern;
        }
        if (typeof override.lighten === "number" && override.lighten >= 0) {
            style.lighten = Math.min(100, override.lighten);
        }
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

/** Mixes a #rrggbb colour towards white by pct (0 = unchanged, 100 = white). Non-hex input is returned as is. */
export function lighten(hex: string, pct: number): string {
    const rgb = parseHex(hex);
    if (!rgb) {
        return hex;
    }
    const t = Math.max(0, Math.min(100, pct)) / 100;
    const out = rgb.map(c => Math.round(c + (255 - c) * t));
    return "#" + out.map(c => c.toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** Deterministic, id-safe pattern id for a fill colour and pattern type. */
export function patternId(color: string, type: PatternType): string {
    return `gsb-p-${color.replace(/[^0-9a-zA-Z]/g, "")}-${type}`;
}

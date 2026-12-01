"use strict";

/**
 * Sort order for Axis categories, Group values and Stack series.
 * Pure functions only, so they can be unit tested without a DOM.
 */

export type SortMode = "data" | "nameAsc" | "nameDesc" | "totalDesc" | "totalAsc" | "custom";

export const SORT_MODES: SortMode[] = ["data", "nameAsc", "nameDesc", "totalDesc", "totalAsc", "custom"];

export interface SortSpec {
    mode: SortMode;
    /** Comma- or newline-separated names, used when mode is "custom". */
    custom?: string;
}

export interface SortInfo {
    /** Display name for the key, if it differs from the key itself. */
    label?: string;
    /** First raw value seen for the key (number, Date, string...), used for natural name sorting. */
    raw?: unknown;
    /** Net total of the measure for the key, used for total sorting. */
    total?: number;
}

export function toSortMode(value: unknown): SortMode {
    return (SORT_MODES as string[]).indexOf(String(value)) >= 0 ? value as SortMode : "data";
}

function normalize(name: string): string {
    return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Splits a custom order on commas or new lines; trims and lower-cases each name. */
export function parseCustomOrder(text: string | undefined): string[] {
    return (text || "").split(/[,\n;]/).map(normalize).filter(n => n.length > 0);
}

const collator = typeof Intl !== "undefined"
    ? new Intl.Collator(undefined, { numeric: true, sensitivity: "base" })
    : null;

function isBlank(value: unknown, label: string): boolean {
    return value === null || value === undefined || value === "" || label === "(Blank)";
}

function asNumber(value: unknown): number | null {
    if (value instanceof Date) {
        return value.getTime();
    }
    return typeof value === "number" && isFinite(value) ? value : null;
}

/**
 * Natural ascending order: numbers and dates by value, text with numbers compared numerically
 * ("Q2" before "Q10"), case-insensitive. Blanks always go last.
 */
export function compareNatural(aRaw: unknown, bRaw: unknown, aLabel: string, bLabel: string): number {
    const aBlank = isBlank(aRaw, aLabel);
    const bBlank = isBlank(bRaw, bLabel);
    if (aBlank || bBlank) {
        return aBlank === bBlank ? 0 : aBlank ? 1 : -1;
    }
    const an = asNumber(aRaw);
    const bn = asNumber(bRaw);
    if (an !== null && bn !== null) {
        return an - bn;
    }
    return collator ? collator.compare(aLabel, bLabel) : aLabel.localeCompare(bLabel);
}

/** Returns the keys in the requested order. Ties keep their data order. */
export function sortKeys(keys: string[], spec: SortSpec | undefined, info: (key: string) => SortInfo): string[] {
    const mode = spec ? spec.mode : "data";
    if (mode === "data" || keys.length < 2) {
        return keys.slice();
    }
    const indexed = keys.map((key, index) => ({ key, index }));
    let compare: (a: { key: string; index: number }, b: { key: string; index: number }) => number;

    switch (mode) {
        case "nameAsc":
        case "nameDesc": {
            const dir = mode === "nameAsc" ? 1 : -1;
            compare = (a, b) => {
                const ia = info(a.key);
                const ib = info(b.key);
                const la = ia.label !== undefined ? ia.label : a.key;
                const lb = ib.label !== undefined ? ib.label : b.key;
                const aBlank = isBlank(ia.raw, la);
                const bBlank = isBlank(ib.raw, lb);
                // Blanks stay last in both directions.
                if (aBlank || bBlank) {
                    return aBlank === bBlank ? 0 : aBlank ? 1 : -1;
                }
                return dir * compareNatural(ia.raw, ib.raw, la, lb);
            };
            break;
        }
        case "totalDesc":
        case "totalAsc": {
            const dir = mode === "totalAsc" ? 1 : -1;
            compare = (a, b) => dir * ((info(a.key).total || 0) - (info(b.key).total || 0));
            break;
        }
        case "custom": {
            const order = parseCustomOrder(spec && spec.custom);
            const rank = (key: string) => {
                const label = info(key).label;
                const i = order.indexOf(normalize(label !== undefined ? label : key));
                return i < 0 ? Number.MAX_SAFE_INTEGER : i;
            };
            compare = (a, b) => rank(a.key) - rank(b.key);
            break;
        }
        default:
            return keys.slice();
    }

    return indexed
        .sort((a, b) => compare(a, b) || a.index - b.index)
        .map(x => x.key);
}

"use strict";

/**
 * Number format options for data labels (segment labels and bar totals), modelled on Power BI's
 * "Format options": Format, Percentage format, Thousands separator, Decimal places, Display units.
 *
 * `planFormat` is pure (unit tested). `createLabelFormatter` turns a plan into a formatter using
 * Power BI's valueFormatter, which applies the report locale's separators and display units.
 */

import { valueFormatter } from "powerbi-visuals-utils-formattingutils";
import { DisplayUnits, resolveUnits } from "./dataModel";

export type LabelFormatType = "general" | "whole" | "decimal" | "currency" | "percent" | "scientific" | "custom";

export const LABEL_FORMAT_TYPES: LabelFormatType[] = ["general", "whole", "decimal", "currency", "percent", "scientific", "custom"];

export interface LabelFormatOptions {
    format: LabelFormatType;
    /** Format string typed by the user, used when format is "custom". */
    customFormat?: string;
    /** Show the value multiplied by 100 with a % sign. */
    percentFormat: boolean;
    thousands: boolean;
    /** Decimal places, or null for Auto. */
    decimals: number | null;
    displayUnits: DisplayUnits;
}

export interface FormatPlan {
    format: string;
    /** valueFormatter "value": 0 = no display units, 1e3 / 1e6 / 1e9 = K / M / bn. */
    unitValue: number;
    /** Decimal places once display units apply (or to override the model format). */
    precision?: number;
}

const UNIT_VALUES: { [k: string]: number } = { none: 0, thousands: 1e3, millions: 1e6, billions: 1e9 };

const CURRENCY_CHARS = /[$€£¥₹₩₽¢₺₪₫฿]/;

export function toLabelFormatType(value: unknown): LabelFormatType {
    return (LABEL_FORMAT_TYPES as string[]).indexOf(String(value)) >= 0 ? value as LabelFormatType : "general";
}

/** True when a model format string contains a currency symbol. */
export function hasCurrency(modelFormat: string | undefined): boolean {
    return !!modelFormat && CURRENCY_CHARS.test(modelFormat);
}

function decimalsPart(n: number): string {
    return n > 0 ? "." + "0".repeat(n) : "";
}

function clampDecimals(d: number | null): number | null {
    if (d === null || d === undefined || !isFinite(d)) {
        return null;
    }
    return Math.max(0, Math.min(10, Math.round(d)));
}

/** Works out the format string, display unit and precision for one set of options. */
export function planFormat(opts: LabelFormatOptions, modelFormat: string | undefined, maxAbs: number): FormatPlan {
    const d = clampDecimals(opts.decimals);
    const grouping = opts.thousands ? "#,0" : "0";
    const fmt = opts.format;

    // Format strings that already say how to show the number: no display units.
    if (fmt === "custom" && opts.customFormat && opts.customFormat.trim()) {
        return { format: opts.customFormat, unitValue: 0 };
    }
    if (fmt === "percent" || (opts.percentFormat && (fmt === "general" || fmt === "whole" || fmt === "decimal"))) {
        return { format: grouping + decimalsPart(d !== null ? d : 1) + "%", unitValue: 0 };
    }
    if (fmt === "scientific") {
        return { format: "0" + decimalsPart(d !== null ? d : 2) + "E+00", unitValue: 0 };
    }

    const unit = resolveUnits(opts.displayUnits, maxAbs);
    const unitValue = UNIT_VALUES[unit] || 0;
    const scaled = unitValue > 0;

    switch (fmt) {
        case "whole":
            return { format: grouping, unitValue, precision: d !== null ? d : 0 };
        case "decimal": {
            const n = d !== null ? d : 2;
            return { format: grouping + decimalsPart(n), unitValue, precision: n };
        }
        case "currency": {
            const n = d !== null ? d : 2;
            // Reuse the measure's own currency format (symbol and placement); otherwise a $ prefix.
            const format = hasCurrency(modelFormat) ? modelFormat : "\\$" + grouping + decimalsPart(n);
            return { format, unitValue, precision: n };
        }
        default: {
            // General (and an empty Custom): the measure's own format, else a plain number.
            const format = modelFormat || (grouping + ".##");
            const precision = d !== null ? d : scaled ? 1 : undefined;
            return { format, unitValue, precision };
        }
    }
}

/** A formatter for one set of options, using the report's locale for separators. */
export function createLabelFormatter(
    opts: LabelFormatOptions, modelFormat: string | undefined, culture: string, maxAbs: number
): (value: number) => string {
    const plan = planFormat(opts, modelFormat, maxAbs);
    const options: valueFormatter.ValueFormatterOptions = {
        format: plan.format,
        value: plan.unitValue,
        cultureSelector: culture || "en-US"
    };
    if (plan.precision !== undefined) {
        options.precision = plan.precision;
    }
    try {
        const formatter = valueFormatter.create(options);
        return (value: number) => formatter.format(value);
    } catch {
        // A malformed custom format string should never break the chart.
        return (value: number) => value.toLocaleString(culture || undefined);
    }
}

/** The measure's own format (General, Auto units, Auto decimals): used for tooltips. */
export function createModelFormatter(modelFormat: string | undefined, culture: string): (value: number) => string {
    return createLabelFormatter(
        { format: "general", percentFormat: false, thousands: true, decimals: null, displayUnits: "none" },
        modelFormat, culture, 0);
}

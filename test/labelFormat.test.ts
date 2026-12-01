// valueFormatter reads window.navigator / window.location; give it a minimal browser stand-in.
(globalThis as unknown as { window: unknown }).window = { navigator: { language: "en-US" }, location: { search: "" } };

import { test } from "node:test";
import * as assert from "node:assert/strict";
import { createLabelFormatter, createModelFormatter, hasCurrency, LabelFormatOptions, planFormat } from "../src/labelFormat";

const base: LabelFormatOptions = { format: "general", percentFormat: false, thousands: true, decimals: null, displayUnits: "none" };
const fmt = (o: Partial<LabelFormatOptions>, v: number, model?: string, maxAbs = 0, culture = "en-US") =>
    createLabelFormatter({ ...base, ...o }, model, culture, maxAbs)(v);

test("format strings for each format type", () => {
    assert.deepEqual(planFormat({ ...base, format: "whole" }, undefined, 0), { format: "#,0", unitValue: 0, precision: 0 });
    assert.equal(planFormat({ ...base, format: "whole", thousands: false }, undefined, 0).format, "0");
    assert.equal(planFormat({ ...base, format: "decimal", decimals: 3 }, undefined, 0).format, "#,0.000");
    assert.equal(planFormat({ ...base, format: "percent" }, undefined, 0).format, "#,0.0%");
    assert.equal(planFormat({ ...base, format: "scientific" }, undefined, 0).format, "0.00E+00");
    assert.equal(planFormat({ ...base, format: "custom", customFormat: "#,0.0\" pts\"" }, undefined, 0).format, "#,0.0\" pts\"");
});

test("currency reuses the measure's currency format, otherwise $", () => {
    assert.ok(hasCurrency("\\$#,0;(\\$#,0)"));
    assert.ok(!hasCurrency("#,0.00"));
    assert.equal(planFormat({ ...base, format: "currency" }, "#,0.00 €", 0).format, "#,0.00 €");
    assert.equal(planFormat({ ...base, format: "currency" }, "#,0", 0).format, "\\$#,0.00");
});

test("end-to-end formatting", () => {
    assert.equal(fmt({ format: "whole" }, 1234.5), "1,235");
    assert.equal(fmt({ format: "whole", thousands: false }, 1234.5), "1235");
    assert.equal(fmt({ format: "currency", decimals: 2 }, 1234.5), "$1,234.50");
    assert.equal(fmt({ format: "percent" }, 0.256), "25.6%");
    assert.equal(fmt({ format: "general", percentFormat: true }, 0.256), "25.6%");
    assert.equal(fmt({ format: "decimal", decimals: 1, displayUnits: "thousands" }, 1234.5), "1.2K");
    assert.equal(fmt({ format: "custom", customFormat: "#,0.0\" pts\"" }, 1234.5), "1,234.5 pts");
});

test("general keeps today's look: auto units pick K with 1 decimal", () => {
    assert.equal(fmt({ displayUnits: "auto" }, 39856, undefined, 80000), "39.9K");
    assert.equal(fmt({}, 1234.5), "1,234.5");
});

test("general applies the measure's model format", () => {
    assert.equal(fmt({}, -39856, "\\$#,0;(\\$#,0);\\$#,0"), "($39,856)");
    assert.equal(createModelFormatter("0.0%", "en-US")(0.256), "25.6%");
});

test("report locale sets the separators", () => {
    assert.equal(fmt({ format: "decimal", decimals: 2 }, 1234.5, undefined, 0, "de-DE"), "1.234,50");
});

test("an empty custom format falls back to general", () => {
    assert.equal(fmt({ format: "custom", customFormat: "  " }, 1234.5), "1,234.5");
});

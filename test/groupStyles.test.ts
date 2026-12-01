import { test } from "node:test";
import * as assert from "node:assert/strict";
import { applyShade, assignSlots, autoStyle, darken, lighten, MAX_SCENARIO_SLOTS, parseSlots, patternId, resolveGroupStyle } from "../src/groupStyles";

test("lighten mixes towards white", () => {
    assert.equal(lighten("#118DFF", 0), "#118DFF");
    assert.equal(lighten("#000000", 100), "#FFFFFF");
    assert.equal(lighten("#000000", 50), "#808080");
    assert.equal(lighten("#abc", 0), "#AABBCC");
    assert.equal(lighten("#000000", 150), "#FFFFFF");
    assert.equal(lighten("not-a-colour", 30), "not-a-colour");
});

test("darken mixes towards black; applyShade picks the direction from the sign", () => {
    assert.equal(darken("#FFFFFF", 100), "#000000");
    assert.equal(darken("#FFFFFF", 50), "#808080");
    assert.equal(applyShade("#000000", 50), "#808080");
    assert.equal(applyShade("#FFFFFF", -50), "#808080");
    assert.equal(applyShade("#118DFF", 0), "#118DFF");
});

test("shades + patterns: first scenario solid, second lighter, third striped", () => {
    assert.deepEqual(autoStyle(0, "both"), { pattern: "solid", shade: 0, patternSize: 8 });
    assert.deepEqual(autoStyle(1, "both"), { pattern: "solid", shade: 35, patternSize: 8 });
    assert.deepEqual(autoStyle(2, "both"), { pattern: "diagonal", shade: 0, patternSize: 8 });
});

test("shades only and patterns only", () => {
    assert.deepEqual([0, 1, 2].map(i => autoStyle(i, "shades").shade), [0, 30, 50]);
    assert.ok([0, 1, 2].every(i => autoStyle(i, "shades").pattern === "solid"));
    assert.deepEqual([0, 1, 2].map(i => autoStyle(i, "patterns").pattern), ["solid", "diagonal", "crosshatch"]);
    assert.ok([0, 1, 2].every(i => autoStyle(i, "patterns").shade === 0));
});

test("styles cycle when there are more scenarios than styles", () => {
    assert.deepEqual(autoStyle(6, "patterns"), autoStyle(0, "patterns"));
});

test("pattern override beats automatic styling", () => {
    assert.equal(resolveGroupStyle(0, "both", { pattern: "dots" }).pattern, "dots");
    assert.deepEqual(resolveGroupStyle(1, "both", { pattern: "auto" }), autoStyle(1, "both"));
    assert.deepEqual(resolveGroupStyle(1, "both", { pattern: "bogus" }), autoStyle(1, "both"));
});

test("shade override: lighter / darker / none with an amount", () => {
    assert.equal(resolveGroupStyle(0, "both", { shadeDirection: "darker", shadeAmount: 30 }).shade, -30);
    assert.equal(resolveGroupStyle(0, "both", { shadeDirection: "lighter", shadeAmount: 10 }).shade, 10);
    assert.equal(resolveGroupStyle(1, "both", { shadeDirection: "none", shadeAmount: 40 }).shade, 0);
    // Direction without an amount keeps the automatic amount, or 30% when automatic is unshaded.
    assert.equal(resolveGroupStyle(1, "both", { shadeDirection: "darker" }).shade, -35);
    assert.equal(resolveGroupStyle(0, "both", { shadeDirection: "darker" }).shade, -30);
    // Amount without a direction keeps the automatic direction.
    assert.equal(resolveGroupStyle(1, "both", { shadeAmount: 20 }).shade, 20);
});

test("older saved 'lighten' setting still applies", () => {
    assert.equal(resolveGroupStyle(2, "both", { lighten: 20 }).shade, 20);
    assert.equal(resolveGroupStyle(2, "both", { lighten: 20, shadeDirection: "darker", shadeAmount: 15 }).shade, -15);
});

test("pattern size override is clamped", () => {
    assert.equal(resolveGroupStyle(2, "both", { patternSize: 14 }).patternSize, 14);
    assert.equal(resolveGroupStyle(2, "both", { patternSize: 1 }).patternSize, 4);
    assert.equal(resolveGroupStyle(2, "both", { patternSize: 99 }).patternSize, 32);
});

test("off ignores overrides", () => {
    assert.deepEqual(resolveGroupStyle(2, "off", { pattern: "dots", shadeDirection: "darker", patternSize: 20 }),
        { pattern: "solid", shade: 0, patternSize: 8 });
});

test("pattern ids are id-safe and include the size", () => {
    assert.equal(patternId("#118DFF", "diagonal", 12), "gsb-p-118DFF-diagonal-12");
    assert.equal(patternId("#118DFF", "diagonal"), "gsb-p-118DFF-diagonal-8");
});

test("scenario slots: keep saved, append new, never remove, cap at the maximum", () => {
    assert.deepEqual(assignSlots([], ["Budget", "Actual"]), { slots: ["Budget", "Actual"], changed: true });
    assert.deepEqual(assignSlots(["Budget", "Actual"], ["Actual", "Budget"]), { slots: ["Budget", "Actual"], changed: false });
    // Forecast is new; Budget is filtered out but keeps its slot.
    assert.deepEqual(assignSlots(["Budget", "Actual"], ["Actual", "Forecast"]), { slots: ["Budget", "Actual", "Forecast"], changed: true });
    assert.deepEqual(assignSlots(["a", "b"], ["c", "d"], 3), { slots: ["a", "b", "c"], changed: true });
    assert.equal(MAX_SCENARIO_SLOTS, 12);
});

test("parseSlots tolerates empty and bad input", () => {
    assert.deepEqual(parseSlots('["Budget","Actual"]'), ["Budget", "Actual"]);
    assert.deepEqual(parseSlots(""), []);
    assert.deepEqual(parseSlots("not json"), []);
    assert.deepEqual(parseSlots('{"a":1}'), []);
    assert.deepEqual(parseSlots(undefined), []);
});

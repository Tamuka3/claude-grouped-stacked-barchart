import { test } from "node:test";
import * as assert from "node:assert/strict";
import { autoStyle, lighten, patternId, resolveGroupStyle } from "../src/groupStyles";

test("lighten mixes towards white", () => {
    assert.equal(lighten("#118DFF", 0), "#118DFF");
    assert.equal(lighten("#000000", 100), "#FFFFFF");
    assert.equal(lighten("#000000", 50), "#808080");
    assert.equal(lighten("#abc", 0), "#AABBCC");
    assert.equal(lighten("#000000", 150), "#FFFFFF");
    assert.equal(lighten("not-a-colour", 30), "not-a-colour");
});

test("shades + patterns: first scenario solid, second lighter, third striped", () => {
    assert.deepEqual(autoStyle(0, "both"), { pattern: "solid", lighten: 0 });
    assert.deepEqual(autoStyle(1, "both"), { pattern: "solid", lighten: 35 });
    assert.deepEqual(autoStyle(2, "both"), { pattern: "diagonal", lighten: 0 });
});

test("shades only and patterns only", () => {
    assert.deepEqual([0, 1, 2].map(i => autoStyle(i, "shades").lighten), [0, 30, 50]);
    assert.ok([0, 1, 2].every(i => autoStyle(i, "shades").pattern === "solid"));
    assert.deepEqual([0, 1, 2].map(i => autoStyle(i, "patterns").pattern), ["solid", "diagonal", "crosshatch"]);
    assert.ok([0, 1, 2].every(i => autoStyle(i, "patterns").lighten === 0));
});

test("styles cycle when there are more scenarios than styles", () => {
    assert.deepEqual(autoStyle(6, "patterns"), autoStyle(0, "patterns"));
});

test("overrides beat automatic styling", () => {
    assert.deepEqual(resolveGroupStyle(0, "both", { pattern: "dots" }), { pattern: "dots", lighten: 0 });
    assert.deepEqual(resolveGroupStyle(2, "both", { lighten: 20 }), { pattern: "diagonal", lighten: 20 });
    assert.deepEqual(resolveGroupStyle(1, "both", { pattern: "auto", lighten: -1 }), autoStyle(1, "both"));
    assert.deepEqual(resolveGroupStyle(1, "both", { pattern: "bogus" }), autoStyle(1, "both"));
});

test("off ignores overrides", () => {
    assert.deepEqual(resolveGroupStyle(2, "off", { pattern: "dots", lighten: 40 }), { pattern: "solid", lighten: 0 });
});

test("pattern ids are id-safe", () => {
    assert.equal(patternId("#118DFF", "diagonal"), "gsb-p-118DFF-diagonal");
});

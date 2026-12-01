import { test } from "node:test";
import * as assert from "node:assert/strict";
import { axisLabels, buildModel, formatNumber, ModelInput, resolveUnits } from "../src/dataModel";

// Rows: (Axis, Group) pairs; series = stack values.
const input = (): ModelInput<string> => ({
    rowCount: 4,
    categoryValues: ["2024", "2024", "2025", "2025"],
    groupValues: ["Plan", "Actual", "Plan", "Actual"],
    hasStacks: true,
    measureName: "Sales",
    series: [
        { key: "A", name: "North", color: "#111", selectionId: "s:A", values: [10, 12, 20, null], pointId: r => `A${r}` },
        { key: "B", name: "South", color: "#222", selectionId: "s:B", values: [5, -3, 10, 8], pointId: r => `B${r}` }
    ]
});

test("groups rows into categories > bars > stacked segments", () => {
    const m = buildModel(input(), "stacked");
    assert.deepEqual(m.categories.map(c => c.label), ["2024", "2025"]);
    assert.deepEqual(m.groups, ["Plan", "Actual"]);
    const plan2024 = m.categories[0].bars[0];
    assert.equal(plan2024.groupLabel, "Plan");
    assert.equal(plan2024.groupIndex, 0);
    assert.equal(m.categories[0].bars[1].groupIndex, 1);
    assert.deepEqual(plan2024.segments.map(s => [s.start, s.end]), [[0, 10], [10, 15]]);
    assert.equal(plan2024.total, 15);
    assert.equal(m.maxValue, 30);
});

test("negative values stack below zero", () => {
    const m = buildModel(input(), "stacked");
    const actual2024 = m.categories[0].bars[1];
    assert.deepEqual(actual2024.segments.map(s => [s.start, s.end]), [[0, 12], [0, -3]]);
    assert.equal(m.minValue, -3);
    assert.equal(actual2024.total, 9);
});

test("null values are skipped", () => {
    const m = buildModel(input(), "stacked");
    const actual2025 = m.categories[1].bars[1];
    assert.equal(actual2025.segments.length, 1);
    assert.equal(actual2025.segments[0].seriesName, "South");
    assert.equal(actual2025.segments[0].selectionId, "B3");
});

test("percent mode normalises each bar to 1", () => {
    const m = buildModel(input(), "percent");
    const plan2025 = m.categories[1].bars[0];
    assert.ok(Math.abs(plan2025.positiveExtent - 1) < 1e-9);
    assert.ok(Math.abs(plan2025.segments[0].displayValue - 2 / 3) < 1e-9);
});

test("highlights dim non-highlighted segments", () => {
    const i = input();
    i.series[0].highlights = [10, null, null, null];
    i.series[1].highlights = [null, null, null, null];
    const m = buildModel(i, "stacked");
    assert.equal(m.hasHighlights, true);
    assert.equal(m.categories[0].bars[0].segments[0].highlighted, true);
    assert.equal(m.categories[0].bars[0].segments[1].highlighted, false);
});

test("works without group or category fields", () => {
    const m = buildModel({ rowCount: 1, hasStacks: false, measureName: "Sales",
        series: [{ key: "q", name: "Sales", color: "#000", selectionId: "q", values: [42], pointId: () => "p" }] }, "stacked");
    assert.equal(m.categories.length, 1);
    assert.equal(m.categories[0].bars.length, 1);
    assert.equal(m.hasGroups, false);
});

test("number formatting", () => {
    assert.equal(resolveUnits("auto", 2_500_000), "millions");
    assert.equal(resolveUnits("auto", 500), "none");
    assert.equal(formatNumber(2_500_000, "millions", 1), "2.5M");
});

test("sorts axis, group and stack independently", () => {
    const i = input();
    i.sort = {
        axis: { mode: "nameDesc" },
        group: { mode: "custom", custom: "Actual, Plan" },
        stack: { mode: "totalDesc" }
    };
    const m = buildModel(i, "stacked");
    assert.deepEqual(m.categories.map(c => c.label), ["2025", "2024"]);
    assert.deepEqual(m.groups, ["Actual", "Plan"]);
    assert.deepEqual(m.categories[0].bars.map(b => b.groupLabel), ["Actual", "Plan"]);
    assert.deepEqual(m.categories[0].bars.map(b => b.groupIndex), [0, 1]);
    // North totals 42, South 20: North stays first (bottom of the stack), and seriesIndex follows model.series.
    assert.deepEqual(m.series.map(s => s.name), ["North", "South"]);
    i.sort.stack = { mode: "totalAsc" };
    const m2 = buildModel(i, "stacked");
    assert.deepEqual(m2.series.map(s => s.name), ["South", "North"]);
    const plan2024 = m2.categories[1].bars.find(b => b.groupLabel === "Plan");
    assert.deepEqual(plan2024.segments.map(s => [s.seriesName, s.seriesIndex, s.start, s.end]),
        [["South", 0, 0, 5], ["North", 1, 5, 15]]);
});

test("group total sort uses the measure total", () => {
    const i = input();
    i.sort = { group: { mode: "totalAsc" } };
    // Plan = 10+5+20+10 = 45, Actual = 12-3+8 = 17
    assert.deepEqual(buildModel(i, "stacked").groups, ["Actual", "Plan"]);
});

test("axis labels: one level keeps raw values, expanded levels join parent-first", () => {
    const d = new Date(2025, 0, 1);
    const one = axisLabels([[d, null]], 2);
    assert.equal(one.raw[0], d);
    assert.equal(one.labels[1], "(Blank)");
    const two = axisLabels([[2025, 2025, 2026], ["Qtr 2", "Qtr 10", "Qtr 1"]], 3);
    assert.deepEqual(two.labels, ["2025 Qtr 2", "2025 Qtr 10", "2026 Qtr 1"]);
    assert.deepEqual(two.raw, two.labels);
});

test("expanded axis sorts by parent, then child", () => {
    const ax = axisLabels([[2026, 2025, 2025], ["Qtr 1", "Qtr 10", "Qtr 2"]], 3);
    const m = buildModel({
        rowCount: 3, categoryValues: ax.labels, categoryRaw: ax.raw, hasStacks: false, measureName: "Sales",
        series: [{ key: "q", name: "Sales", color: "#000", selectionId: "q", values: [1, 2, 3], pointId: r => `p${r}` }],
        sort: { axis: { mode: "nameAsc" } }
    }, "stacked");
    assert.deepEqual(m.categories.map(c => c.label), ["2025 Qtr 2", "2025 Qtr 10", "2026 Qtr 1"]);
});

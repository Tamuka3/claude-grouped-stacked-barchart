import { test } from "node:test";
import * as assert from "node:assert/strict";
import { compareNatural, parseCustomOrder, sortKeys, toSortMode } from "../src/sorting";

const byName = (raw: { [k: string]: unknown } = {}) => (k: string) => ({ raw: k in raw ? raw[k] : k });

test("natural name order: Q2 before Q10, case-insensitive", () => {
    assert.deepEqual(sortKeys(["Q10", "q2", "Q1"], { mode: "nameAsc" }, byName()), ["Q1", "q2", "Q10"]);
    assert.deepEqual(sortKeys(["Q10", "q2", "Q1"], { mode: "nameDesc" }, byName()), ["Q10", "q2", "Q1"]);
});

test("numbers and dates compare by value, not by label", () => {
    assert.ok(compareNatural(9, 10, "9", "10") < 0);
    const jan = new Date(2025, 0, 1);
    const feb = new Date(2025, 1, 1);
    const keys = ["Feb", "Jan"];
    assert.deepEqual(sortKeys(keys, { mode: "nameAsc" }, byName({ Feb: feb, Jan: jan })), ["Jan", "Feb"]);
});

test("blanks go last in both directions", () => {
    const info = byName({ "(Blank)": null });
    assert.deepEqual(sortKeys(["(Blank)", "B", "A"], { mode: "nameAsc" }, info), ["A", "B", "(Blank)"]);
    assert.deepEqual(sortKeys(["(Blank)", "A", "B"], { mode: "nameDesc" }, info), ["B", "A", "(Blank)"]);
});

test("total sort, ties keep data order", () => {
    const totals: { [k: string]: number } = { a: 5, b: 20, c: 5, d: -3 };
    const info = (k: string) => ({ total: totals[k] });
    assert.deepEqual(sortKeys(["a", "b", "c", "d"], { mode: "totalDesc" }, info), ["b", "a", "c", "d"]);
    assert.deepEqual(sortKeys(["a", "b", "c", "d"], { mode: "totalAsc" }, info), ["d", "a", "c", "b"]);
});

test("custom order: listed first, then the rest in data order; unknown names ignored", () => {
    const keys = ["Actual", "Budget", "Forecast", "Stretch"];
    assert.deepEqual(sortKeys(keys, { mode: "custom", custom: " forecast ,BUDGET, Nope" }, byName()),
        ["Forecast", "Budget", "Actual", "Stretch"]);
    assert.deepEqual(sortKeys(keys, { mode: "custom", custom: "" }, byName()), keys);
});

test("data order and parsing helpers", () => {
    assert.deepEqual(sortKeys(["b", "a"], { mode: "data" }, byName()), ["b", "a"]);
    assert.deepEqual(sortKeys(["b", "a"], undefined, byName()), ["b", "a"]);
    assert.deepEqual(parseCustomOrder("A, b\nC;  d  e "), ["a", "b", "c", "d e"]);
    assert.equal(toSortMode("totalDesc"), "totalDesc");
    assert.equal(toSortMode("bogus"), "data");
});

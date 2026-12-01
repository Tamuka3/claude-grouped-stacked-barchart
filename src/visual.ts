"use strict";

import powerbi from "powerbi-visuals-api";
import { FormattingSettingsService, formattingSettings } from "powerbi-visuals-utils-formattingmodel";
import { axisBottom, axisLeft, scaleBand, scaleLinear, ScaleBand, ScaleLinear, select, Selection } from "d3";
import "./../style/visual.less";

import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisual = powerbi.extensibility.visual.IVisual;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;
import IVisualEventService = powerbi.extensibility.IVisualEventService;
import ISelectionManager = powerbi.extensibility.ISelectionManager;
import ISelectionId = powerbi.visuals.ISelectionId;
import ITooltipService = powerbi.extensibility.ITooltipService;
import ILocalizationManager = powerbi.extensibility.ILocalizationManager;
import VisualTooltipDataItem = powerbi.extensibility.VisualTooltipDataItem;
import DataView = powerbi.DataView;
import DataViewCategoryColumn = powerbi.DataViewCategoryColumn;
import DataViewValueColumnGroup = powerbi.DataViewValueColumnGroup;

import {
    LabelFormatSettings, legendPlacement, localizeEnumItems, patternItems, shadeDirectionItems, textStyle, TextStyle,
    VisualFormattingSettingsModel
} from "./settings";
import {
    applyShade, assignSlots, GroupStyle, GroupStyleMode, GroupStyleOverride, lighten, parseSlots, MAX_PATTERN_SIZE, MIN_PATTERN_SIZE,
    patternId, PatternType, resolveGroupStyle
} from "./groupStyles";
import { SortSpec, toSortMode } from "./sorting";
import { createLabelFormatter, createModelFormatter, LabelFormatOptions, toLabelFormatType } from "./labelFormat";
import {
    axisLabels, buildModel, ChartModel, DisplayUnits, formatNumber, formatPercent, ModelInput,
    resolveUnits, Segment, StackMode, toLabel
} from "./dataModel";

type SvgSel<T extends SVGElement = SVGGElement> = Selection<T, unknown, null, undefined>;

interface Margins { top: number; right: number; bottom: number; left: number; }

interface LaidOutSegment {
    segment: Segment<ISelectionId>;
    categoryLabel: string;
    groupLabel: string;
    barTotal: number;
    /** Position in keyboard navigation: bar ordinal across the chart, segment ordinal within the bar. */
    barOrdinal: number;
    segOrdinal: number;
    x: number; y: number; width: number; height: number;
}

interface GroupInfo {
    index: number;
    label: string;
    selectionId: ISelectionId;
    override: GroupStyleOverride;
}

interface PatternDef { id: string; type: PatternType; background: string; ink: string; size: number; }

/** Neutral swatch colour used to show scenario styles in the legend. */
const SCENARIO_SWATCH = "#8A8886";

const FONT_FAMILY = "\"Segoe UI\", wf_segoe-ui_normal, helvetica, arial, sans-serif";
const LEGEND_SWATCH = 10;

/** Space kept for the scrollbar when bars have a fixed size and don't fit. */
const SCROLLBAR = 10;

type FontSpec = number | TextStyle;

function cssFont(font: FontSpec): string {
    if (typeof font === "number") {
        return `${font}px ${FONT_FAMILY}`;
    }
    return `${font.italic ? "italic " : ""}${font.bold ? "bold " : ""}${font.size}px ${font.family}`;
}

function fontSize(font: FontSpec): number {
    return typeof font === "number" ? font : font.size;
}

let measureCanvas: HTMLCanvasElement | null = null;
function measureText(text: string, font: FontSpec): number {
    if (!measureCanvas) {
        measureCanvas = document.createElement("canvas");
    }
    const ctx = measureCanvas.getContext("2d");
    ctx.font = cssFont(font);
    return ctx.measureText(text).width;
}

function truncate(text: string, maxWidth: number, font: FontSpec): string {
    if (maxWidth <= 0) {
        return "";
    }
    if (measureText(text, font) <= maxWidth) {
        return text;
    }
    const ellipsis = "…";
    let lo = 0;
    let hi = text.length;
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (measureText(text.slice(0, mid) + ellipsis, font) <= maxWidth) {
            lo = mid;
        } else {
            hi = mid - 1;
        }
    }
    return lo === 0 ? "" : text.slice(0, lo) + ellipsis;
}

/** Applies a text style (font, size, weight, slant, underline, colour) to a d3 text selection. */
function styleText<S extends Selection<any, any, any, any>>(sel: S, ts: TextStyle, color?: string | ((d: any) => string)): S {
    sel.style("font-family", ts.family)
        .style("font-size", `${ts.size}px`)
        .style("font-weight", ts.bold ? "bold" : "normal")
        .style("font-style", ts.italic ? "italic" : "normal")
        .style("text-decoration", ts.underline ? "underline" : "none")
        .attr("fill", color !== undefined ? color : ts.color);
    return sel;
}

export class Visual implements IVisual {
    private host: IVisualHost;
    private events: IVisualEventService;
    private selectionManager: ISelectionManager;
    private tooltipService: ITooltipService;
    private localization: ILocalizationManager;
    /** Keyboard focus position, kept across re-renders. */
    private focusBar = 0;
    private focusSeg = 0;
    private laidOut: LaidOutSegment[] = [];
    private formattingSettings: VisualFormattingSettingsModel;
    private formattingSettingsService: FormattingSettingsService;

    private root: HTMLElement;
    private svg: SvgSel<SVGSVGElement>;
    /** Scrollable panel holding the plot (bars, labels, category axis) when bars have a fixed size. */
    private scroller: Selection<HTMLDivElement, unknown, null, undefined>;
    private innerSvg: SvgSel<SVGSVGElement>;
    private legendG: SvgSel;
    private plotG: SvgSel;
    private gridG: SvgSel;
    private barsG: SvgSel;
    private labelsG: SvgSel;
    private valueAxisG: SvgSel;
    private categoryAxisG: SvgSel;
    private landing: Selection<HTMLDivElement, unknown, null, undefined>;

    private model: ChartModel<ISelectionId> | null = null;
    private defs: SvgSel<SVGDefsElement>;
    /** Group (scenario) label -> selection id, position and Format-pane overrides. */
    private groupInfos = new Map<string, GroupInfo>();
    private groupStyleMode: GroupStyleMode = "both";
    private lastObjects: powerbi.DataViewObjects | undefined;
    private lastPersisted = "";
    private categoryDisplayName = "Axis";
    private groupDisplayName = "Group";
    private stackDisplayName = "Stack";
    /** The measure's format string from the data model, and a formatter that applies it (tooltips). */
    private modelFormat: string | undefined;
    private modelValue: (v: number) => string = v => v.toLocaleString();

    constructor(options: VisualConstructorOptions) {
        this.host = options.host;
        this.events = options.host.eventService;
        this.selectionManager = options.host.createSelectionManager();
        this.tooltipService = options.host.tooltipService;
        this.localization = options.host.createLocalizationManager();
        localizeEnumItems(this.localization);
        this.formattingSettingsService = new FormattingSettingsService(this.localization);
        this.root = options.element;
        // The scroll panel and landing page are absolutely positioned inside the visual's element.
        if (window.getComputedStyle(this.root).position === "static") {
            this.root.style.position = "relative";
        }

        this.svg = select(this.root).append("svg").classed("gsb-chart", true)
            .attr("role", "group")
            .attr("aria-label", this.t("Aria_Chart", "Grouped and stacked bar chart"));
        this.defs = this.svg.append("defs");
        this.legendG = this.svg.append("g").classed("gsb-legend", true)
            .attr("role", "group")
            .attr("aria-label", this.t("Aria_Legend", "Legend"));
        // The value axis stays fixed; everything that runs along the category axis lives in the scroller.
        this.valueAxisG = this.svg.append("g").classed("gsb-value-axis", true);
        this.scroller = select(this.root).append("div").classed("gsb-scroll", true);
        this.innerSvg = this.scroller.append("svg").classed("gsb-chart gsb-inner", true);
        this.plotG = this.innerSvg.append("g").classed("gsb-plot", true);
        this.gridG = this.plotG.append("g").classed("gsb-grid", true);
        this.barsG = this.plotG.append("g").classed("gsb-bars", true);
        this.labelsG = this.plotG.append("g").classed("gsb-labels", true);
        this.categoryAxisG = this.plotG.append("g").classed("gsb-category-axis", true);

        this.landing = select(this.root).append("div").classed("gsb-landing", true);
        this.landing.append("div").classed("gsb-landing-title", true)
            .text(this.t("Visual_Name", "Grouped & Stacked Bar Chart"));
        const body = this.landing.append("div").classed("gsb-landing-body", true);
        const steps: [string, string][] = [
            [this.t("Role_Axis", "Axis"), this.t("Landing_Axis", "outer category")],
            [this.t("Role_Group", "Group (clustered)"), this.t("Landing_Group", "bars side by side")],
            [this.t("Role_Stack", "Stack (legend)"), this.t("Landing_Stack", "segments in each bar")],
            [this.t("Role_Values", "Values"), this.t("Landing_Values", "a measure")]
        ];
        steps.forEach(([role, hint]) => {
            const line = body.append("div");
            line.append("b").text(role);
            line.append("span").text(` – ${hint}`);
        });

        // Clicking empty space clears selection.
        const isBackground = (target: EventTarget | null) =>
            target === this.svg.node() || target === this.innerSvg.node() || target === this.scroller.node();
        for (const el of [this.svg as Selection<Element, unknown, null, undefined>, this.scroller as Selection<Element, unknown, null, undefined>]) {
            el.on("click", (event: MouseEvent) => {
                if (isBackground(event.target)) {
                    this.clearSelection();
                }
            });
            el.on("contextmenu", (event: MouseEvent) => {
                if (isBackground(event.target)) {
                    // "category" tells Power BI which role the menu's drill commands apply to.
                    this.selectionManager.showContextMenu({} as ISelectionId, { x: event.clientX, y: event.clientY }, "category");
                    event.preventDefault();
                }
            });
        }

        this.selectionManager.registerOnSelectCallback(() => this.applySelectionStyles());
    }

    public update(options: VisualUpdateOptions): void {
        this.events.renderingStarted(options);
        try {
            const dataView = options.dataViews && options.dataViews[0];
            this.formattingSettings = this.formattingSettingsService
                .populateFormattingSettingsModel(VisualFormattingSettingsModel, dataView);

            this.lastObjects = dataView && dataView.metadata ? dataView.metadata.objects : undefined;
            // Map older "top" / "bottom" legend positions onto the new six-way setting.
            const legend = this.formattingSettings.legend.position;
            if (!legend.value) {
                const legacy = legendPlacement(this.legendPositionValue());
                legend.value = legend.items.find(i => i.value === (legacy.atTop ? "topLeft" : "bottomLeft"));
            }
            this.formattingSettings.layout.barSize.visible = this.isFixedBarSize();
            this.formattingSettings.dataLabels.segmentFormat.updateVisibility();
            this.formattingSettings.dataLabels.totalFormat.updateVisibility();
            const mode = this.formattingSettings.general.stackMode.value.value as StackMode;
            this.model = dataView ? this.buildModelFromDataView(dataView, mode) : null;

            const width = options.viewport.width;
            const height = options.viewport.height;
            this.svg.attr("width", width).attr("height", height);

            const hasData = !!this.model && this.model.categories.some(c => c.bars.length > 0);
            this.landing.style("display", hasData ? null : "flex");
            this.svg.style("display", hasData ? null : "none");
            this.scroller.style("display", hasData ? null : "none");

            if (hasData) {
                this.render(width, height);
            }
            this.events.renderingFinished(options);
        } catch (error) {
            console.error("Grouped stacked bar chart update failed", error);
            this.events.renderingFailed(options, String(error));
        }
    }

    public getFormattingModel(): powerbi.visuals.FormattingModel {
        return this.formattingSettingsService.buildFormattingModel(this.formattingSettings);
    }

    // ---------------------------------------------------------------- data

    private buildModelFromDataView(dataView: DataView, mode: StackMode): ChartModel<ISelectionId> | null {
        const categorical = dataView.categorical;
        if (!categorical || !categorical.values || categorical.values.length === 0) {
            return null;
        }

        const categories = categorical.categories || [];
        // Axis is drillable: one column per visible hierarchy level (several after "Expand to next level"), parent first.
        const catCols: DataViewCategoryColumn[] = categories.filter(c => c.source.roles && c.source.roles["category"]);
        const grpCol: DataViewCategoryColumn | undefined = categories.find(c => c.source.roles && c.source.roles["group"]);
        const valueColumns = categorical.values;
        const stackSource = valueColumns.source;
        const hasStacks = !!stackSource && !!stackSource.roles && !!stackSource.roles["stack"];

        this.categoryDisplayName = catCols.length
            ? catCols.map(c => c.source.displayName).join(" › ")
            : this.t("Role_Axis", "Axis");
        this.groupDisplayName = grpCol ? grpCol.source.displayName : this.t("Role_Group", "Group");
        this.stackDisplayName = hasStacks ? stackSource.displayName : this.t("Default_Series", "Series");

        const rowCount = categories.length > 0 ? categories[0].values.length : 1;
        const axis = catCols.length ? axisLabels(catCols.map(c => c.values), rowCount) : null;
        const groupedValues: DataViewValueColumnGroup[] = valueColumns.grouped();
        const palette = this.host.colorPalette;
        const measureName = valueColumns[0].source.displayName;
        this.modelFormat = valueColumns[0].source.format || undefined;
        this.modelValue = createModelFormatter(this.modelFormat, this.culture());

        const series: ModelInput<ISelectionId>["series"] = [];
        groupedValues.forEach((group, index) => {
            const column = group.values.find(v => v.source.roles && v.source.roles["values"]);
            if (!column) {
                return;
            }
            const name = hasStacks ? toLabel(group.name) : column.source.displayName;
            const objects = hasStacks ? group.objects : column.source.objects;
            const fill = objects && objects["dataPoint"] && objects["dataPoint"]["fill"] as powerbi.Fill;
            const color = palette.isHighContrast
                ? palette.foreground.value
                : (fill && fill.solid && fill.solid.color) || palette.getColor(name + "#" + index).value;

            const seriesId = hasStacks
                ? this.host.createSelectionIdBuilder().withSeries(valueColumns, group).createSelectionId()
                : this.host.createSelectionIdBuilder().withMeasure(column.source.queryName).createSelectionId();

            series.push({
                key: hasStacks ? `${index}:${name}` : column.source.queryName,
                name,
                rawName: hasStacks ? group.name : name,
                color,
                selectionId: seriesId,
                values: column.values,
                highlights: column.highlights,
                pointId: (row: number) => {
                    let builder = this.host.createSelectionIdBuilder();
                    for (const col of catCols) { builder = builder.withCategory(col, row); }
                    if (grpCol) { builder = builder.withCategory(grpCol, row); }
                    builder = hasStacks
                        ? builder.withSeries(valueColumns, group)
                        : builder.withMeasure(column.source.queryName);
                    return builder.createSelectionId();
                }
            });
        });

        // Build the per-series colour slices for the formatting pane.
        this.formattingSettings.dataPoint.slices = series.map(s => new formattingSettings.ColorPicker({
            name: "fill",
            displayName: s.name,
            value: { value: s.color },
            selector: hasStacks
                ? s.selectionId.getSelector()
                : { metadata: s.key }
        }));

        const sort = this.formattingSettings.sort;
        const spec = (section: typeof sort.axis): SortSpec => ({
            mode: toSortMode(section.sortBy.value && section.sortBy.value.value),
            custom: section.custom.value
        });
        // Each custom-order box only shows when its section is set to Custom; sections hide for unbound fields.
        for (const section of [sort.axis, sort.groupField, sort.stack]) {
            section.custom.visible = spec(section).mode === "custom";
        }
        sort.groupField.group.visible = !!grpCol;
        sort.stack.group.visible = hasStacks;

        const model = buildModel<ISelectionId>({
            rowCount,
            categoryValues: axis ? axis.labels : undefined,
            categoryRaw: axis ? axis.raw : undefined,
            groupValues: grpCol ? grpCol.values : undefined,
            series,
            hasStacks,
            measureName,
            sort: { axis: spec(sort.axis), group: spec(sort.groupField), stack: spec(sort.stack) }
        }, mode);

        this.buildGroupInfos(grpCol, model.groups);
        return model;
    }

    /** Collects each scenario's selection id and saved overrides, and builds its Format-pane group. */
    private buildGroupInfos(grpCol: DataViewCategoryColumn | undefined, displayOrder: string[]): void {
        const card = this.formattingSettings.groupStyle;
        this.groupStyleMode = card.mode.value.value as GroupStyleMode;
        this.groupInfos = new Map();
        card.visible = !!grpCol;
        card.groups = [card.general];
        if (!grpCol) {
            return;
        }
        const str = (o: powerbi.DataViewObject | undefined, k: string) => o && typeof o[k] === "string" ? String(o[k]) : undefined;
        const num = (o: powerbi.DataViewObject | undefined, k: string) => o && typeof o[k] === "number" ? Number(o[k]) : undefined;

        // Older reports saved per-scenario settings as data-bound formatting (on the Group value).
        // The Service drops those at drilled levels, so they're only read here for a one-time migration.
        const legacy = new Map<string, GroupStyleOverride>();
        grpCol.values.forEach((value, row) => {
            const label = toLabel(value);
            if (this.groupInfos.has(label)) {
                return;
            }
            const objects = grpCol.objects && grpCol.objects[row];
            const saved = objects && objects["groupStyle"];
            if (saved) {
                const o: GroupStyleOverride = {
                    pattern: str(saved, "pattern"), shadeDirection: str(saved, "shadeDirection"),
                    shadeAmount: num(saved, "shadeAmount"), patternSize: num(saved, "patternSize"), lighten: num(saved, "lighten")
                };
                if (Object.keys(o).some(k => o[k as keyof GroupStyleOverride] !== undefined)) {
                    legacy.set(label, o);
                }
            }
            this.groupInfos.set(label, {
                index: this.groupInfos.size,
                label,
                selectionId: this.host.createSelectionIdBuilder().withCategory(grpCol, row).createSelectionId(),
                override: {}
            });
        });

        // Current storage: static numbered slots keyed by scenario name (see assignSlots).
        const statics: powerbi.DataViewObject = (this.lastObjects && this.lastObjects["groupStyle"]) || {};
        const migrated = statics["migrated"] === true;
        const { slots, changed } = assignSlots(parseSlots(statics["slots"]), Array.from(this.groupInfos.keys()));
        const toSave: { [name: string]: powerbi.DataViewPropertyValue } = {};
        if (changed) {
            toSave["slots"] = JSON.stringify(slots);
        }

        this.groupInfos.forEach(info => {
            const n = slots.indexOf(info.label) + 1;
            if (n === 0) {
                return; // beyond the slot limit: automatic styles only
            }
            const fromSlot: GroupStyleOverride = {
                pattern: str(statics, `pattern${n}`), shadeDirection: str(statics, `shadeDirection${n}`),
                shadeAmount: num(statics, `shadeAmount${n}`), patternSize: num(statics, `patternSize${n}`)
            };
            const slotEmpty = Object.keys(fromSlot).every(k => fromSlot[k as keyof GroupStyleOverride] === undefined);
            const old = legacy.get(info.label);
            if (slotEmpty && old && !migrated) {
                // Use the old setting now, and copy it into the slot so it survives drilling from here on.
                info.override = old;
                const direction = old.shadeDirection || (typeof old.lighten === "number" ? "lighter" : undefined);
                const amount = old.shadeAmount !== undefined ? old.shadeAmount : old.lighten;
                if (old.pattern) { toSave[`pattern${n}`] = old.pattern; }
                if (old.patternSize !== undefined) { toSave[`patternSize${n}`] = old.patternSize; }
                if (direction) { toSave[`shadeDirection${n}`] = direction; }
                if (amount !== undefined) { toSave[`shadeAmount${n}`] = amount; }
            } else {
                info.override = fromSlot;
            }
        });
        if (!migrated && legacy.size > 0) {
            toSave["migrated"] = true;
        }
        this.persistGroupStyle(toSave);

        const showOverrides = this.groupStyleMode !== "off";
        const range = (min: number, max: number): powerbi.visuals.NumUpDownFormat => ({
            minValue: { type: powerbi.visuals.ValidatorType.Min, value: min },
            maxValue: { type: powerbi.visuals.ValidatorType.Max, value: max }
        });
        // Format-pane sections follow the displayed (sorted) order; styles stay keyed to each scenario.
        displayOrder.map(label => this.groupInfos.get(label)).filter(info => !!info).forEach(info => {
            const n = slots.indexOf(info.label) + 1;
            if (n === 0) {
                return;
            }
            const resolved = resolveGroupStyle(info.index, this.groupStyleMode, info.override);
            const patternValue = info.override.pattern && patternItems.some(i => i.value === info.override.pattern)
                ? info.override.pattern : "auto";
            const shadeValue = info.override.shadeDirection && shadeDirectionItems.some(i => i.value === info.override.shadeDirection)
                ? info.override.shadeDirection : "auto";
            card.groups.push(new formattingSettings.Group({
                name: `groupStyle_${n}`,
                displayName: info.label,
                visible: showOverrides,
                slices: [
                    new formattingSettings.ItemDropdown({
                        name: `pattern${n}`,
                        displayName: this.t("GroupStyle_Pattern", "Pattern"),
                        items: patternItems,
                        value: patternItems.find(i => i.value === patternValue)
                    }),
                    new formattingSettings.Slider({
                        name: `patternSize${n}`,
                        displayName: this.t("GroupStyle_PatternSize", "Pattern size (px)"),
                        value: resolved.patternSize,
                        options: range(MIN_PATTERN_SIZE, MAX_PATTERN_SIZE),
                        visible: resolved.pattern !== "solid" && resolved.pattern !== "outline"
                    }),
                    new formattingSettings.ItemDropdown({
                        name: `shadeDirection${n}`,
                        displayName: this.t("GroupStyle_Shade", "Shade"),
                        items: shadeDirectionItems,
                        value: shadeDirectionItems.find(i => i.value === shadeValue)
                    }),
                    new formattingSettings.Slider({
                        name: `shadeAmount${n}`,
                        displayName: this.t("GroupStyle_ShadeAmount", "Shade amount (%)"),
                        value: Math.abs(resolved.shade),
                        options: range(0, 90)
                    })
                ]
            }));
        });
    }

    /** Saves slot names / migrated settings once; the re-render this triggers finds nothing new to save. */
    private persistGroupStyle(properties: { [name: string]: powerbi.DataViewPropertyValue }): void {
        if (Object.keys(properties).length === 0) {
            return;
        }
        const key = JSON.stringify(properties);
        if (key === this.lastPersisted) {
            return;
        }
        this.lastPersisted = key;
        try {
            this.host.persistProperties({ merge: [{ objectName: "groupStyle", selector: null, properties }] });
        } catch {
            // Read-only viewers can't save; the in-memory slot assignment still renders correctly.
        }
    }

    /** Legend position value, falling back to the raw saved value for older "top" / "bottom" settings. */
    private legendPositionValue(): string {
        const item = this.formattingSettings.legend.position.value;
        if (item && item.value) {
            return String(item.value);
        }
        const raw = this.lastObjects && this.lastObjects["legend"] && this.lastObjects["legend"]["position"];
        return typeof raw === "string" ? raw : "topLeft";
    }

    private groupStyleFor(groupLabel: string): GroupStyle {
        const info = this.groupInfos.get(groupLabel);
        return resolveGroupStyle(info ? info.index : 0, info ? this.groupStyleMode : "off", info ? info.override : undefined);
    }

    /**
     * Returns the SVG fill (a colour or a url(#pattern)) for a series colour drawn in a scenario style,
     * registering any pattern it needs in `needed`.
     */
    private styledFill(color: string, style: GroupStyle, needed: Map<string, PatternDef>): string {
        const palette = this.host.colorPalette;
        if (palette.isHighContrast) {
            if (style.pattern === "solid" || style.pattern === "outline") {
                return palette.background.value;
            }
            const id = patternId("hc", style.pattern, style.patternSize);
            needed.set(id, {
                id, type: style.pattern, background: palette.background.value, ink: palette.foreground.value, size: style.patternSize
            });
            return `url(#${id})`;
        }
        if (style.pattern === "outline") {
            // Outline: a pale tint inside, with the (shaded) series colour as the border.
            return lighten(applyShade(color, Math.min(0, style.shade)), 80);
        }
        const base = applyShade(color, style.shade);
        if (style.pattern === "solid") {
            return base;
        }
        const id = patternId(base, style.pattern, style.patternSize);
        needed.set(id, { id, type: style.pattern, background: base, ink: "rgba(255,255,255,0.6)", size: style.patternSize });
        return `url(#${id})`;
    }

    private renderPatternDefs(needed: Map<string, PatternDef>): void {
        const patterns = this.defs.selectAll<SVGPatternElement, PatternDef>("pattern")
            .data(Array.from(needed.values()), d => d.id);
        patterns.exit().remove();
        const entered = patterns.enter().append("pattern")
            .attr("id", d => d.id)
            .attr("patternUnits", "userSpaceOnUse")
            .attr("width", d => d.size)
            .attr("height", d => d.size);
        entered.each(function (d) {
            const p = select(this);
            const size = d.size;
            // Line weight and dot size grow gently with the tile so large patterns stay balanced.
            const weight = Math.max(1, Math.min(3, size / 5));
            p.append("rect").attr("width", size).attr("height", size).attr("fill", d.background);
            const line = (x1: number, y1: number, x2: number, y2: number) => p.append("line")
                .attr("x1", x1).attr("y1", y1).attr("x2", x2).attr("y2", y2)
                .attr("stroke", d.ink).attr("stroke-width", weight).attr("stroke-linecap", "square");
            switch (d.type) {
                case "diagonal":
                    line(0, size, size, 0); line(-2, 2, 2, -2); line(size - 2, size + 2, size + 2, size - 2);
                    break;
                case "crosshatch":
                    line(0, size, size, 0); line(0, 0, size, size);
                    break;
                case "horizontal":
                    line(0, size / 2, size, size / 2);
                    break;
                case "dots":
                    p.append("circle").attr("cx", size / 2).attr("cy", size / 2).attr("r", Math.max(1.2, size / 5)).attr("fill", d.ink);
                    break;
            }
        });
    }

    // ----------------------------------------------------------- rendering

    private render(width: number, height: number): void {
        const model = this.model;
        const s = this.formattingSettings;
        const palette = this.host.colorPalette;
        const hc = palette.isHighContrast;
        const fg = hc ? palette.foreground.value : null;

        const horizontal = s.general.orientation.value.value === "horizontal";
        const percent = model.mode === "percent";

        // ---- text styles (high contrast forces the foreground colour)
        const st = (ts: TextStyle): TextStyle => fg ? { ...ts, color: fg } : ts;
        const legendTitleStyle = st(textStyle(s.legend.titleFont, s.legend.titleColor));
        const legendItemStyle = st(textStyle(s.legend.font, s.legend.color));
        const segStyle = st(textStyle(s.dataLabels.font, s.dataLabels.color));
        const totalStyle = st(textStyle(s.dataLabels.totalFont, s.dataLabels.totalColor));
        const catStyle = st(textStyle(s.categoryAxis.font, s.categoryAxis.color));
        const grpStyle = st(textStyle(s.categoryAxis.groupFont, s.categoryAxis.groupColor));

        // ---- legend
        const needed = new Map<string, PatternDef>();
        const showSeriesLegend = model.series.length > 0 && (model.hasStacks || model.series.length > 1);
        const showGroupLegend = model.hasGroups && this.groupStyleMode !== "off" && s.groupStyle.showLegend.value;
        const legendShow = s.legend.show.value && (showSeriesLegend || showGroupLegend);
        const placement = legendPlacement(this.legendPositionValue());
        const legendHeight = legendShow
            ? this.renderLegend(width, legendTitleStyle, legendItemStyle, s.legend.showTitle.value,
                showSeriesLegend, showGroupLegend, needed, placement.align)
            : 0;
        const legendAtTop = placement.atTop;
        this.legendG.attr("transform", `translate(0, ${legendAtTop ? 0 : height - legendHeight})`);
        this.legendG.style("display", legendShow ? null : "none");
        if (!legendShow) {
            this.legendG.selectAll("*").remove();
        }

        // ---- value formatting
        const vaFs = s.valueAxis.fontSize.value;
        const decimals = Math.max(0, Math.min(6, s.valueAxis.decimals.value));
        const maxAbs = Math.max(Math.abs(model.minValue), Math.abs(model.maxValue));
        const units = resolveUnits(s.valueAxis.displayUnits.value.value as DisplayUnits, maxAbs);
        const fmtAxis = (v: number) => percent ? formatPercent(v, 0) : formatNumber(v, units, decimals);
        // Data labels have their own number format options (see LabelFormatSettings).
        const segFormat = createLabelFormatter(this.labelFormatOptions(s.dataLabels.segmentFormat), this.modelFormat, this.culture(), maxAbs);
        const totalFormat = createLabelFormatter(this.labelFormatOptions(s.dataLabels.totalFormat), this.modelFormat, this.culture(), maxAbs);
        const segDecimals = s.dataLabels.segmentFormat.decimals.value;
        const shareDecimals = typeof segDecimals === "number" && isFinite(segDecimals) ? Math.max(0, Math.min(10, segDecimals)) : 1;

        const valueDomain: [number, number] = percent
            ? [model.minValue < 0 ? -1 : 0, model.maxValue > 0 ? 1 : 0]
            : [model.minValue, model.maxValue === model.minValue ? model.minValue + 1 : model.maxValue];

        // ---- margins
        const showCatAxis = s.categoryAxis.show.value;
        const showGroupLabels = showCatAxis && s.categoryAxis.showGroupLabels.value && model.hasGroups;
        const showValueAxis = s.valueAxis.show.value;
        const showTotals = s.dataLabels.showTotals.value;
        const catRow = catStyle.size + 8;
        const grpRow = showGroupLabels ? grpStyle.size + 6 : 0;

        const margin: Margins = { top: 8, right: 12, bottom: 8, left: 8 };
        if (legendAtTop) { margin.top += legendHeight; } else { margin.bottom += legendHeight; }

        const probeScale = scaleLinear().domain(valueDomain).nice();
        const tickCount = Math.max(2, Math.floor((horizontal ? width : height) / 70));
        const probeTicks = probeScale.ticks(tickCount).map(fmtAxis);
        const maxTickWidth = probeTicks.reduce((m, t) => Math.max(m, measureText(t, vaFs)), 0);

        let groupColWidth = 0;
        let categoryColWidth = 0;
        /** Width set aside to the right of horizontal bars for their totals. */
        let totalsReserve = 0;
        const labelAlign = String((s.dataLabels.align.value && s.dataLabels.align.value.value) || "center");
        const totalAlign = String((s.dataLabels.totalAlign.value && s.dataLabels.totalAlign.value.value) || "auto");
        if (horizontal) {
            if (showCatAxis) {
                const maxCat = model.categories.reduce((m, c) => Math.max(m, measureText(c.label, catStyle)), 0);
                categoryColWidth = Math.min(maxCat, width * 0.25);
                if (showGroupLabels) {
                    const maxGrp = model.groups.reduce((m, g) => Math.max(m, measureText(g, grpStyle)), 0);
                    groupColWidth = Math.min(maxGrp, width * 0.2) + 8;
                }
                margin.left += categoryColWidth + groupColWidth + 8;
            }
            if (showValueAxis) {
                margin.bottom += vaFs + 10;
                margin.right += maxTickWidth / 2;
            }
            if (showTotals) {
                totalsReserve = probeTicks.reduce((m, t) => Math.max(m, measureText(t, totalStyle)), 0) + 6;
                margin.right += totalsReserve;
            }
        } else {
            if (showValueAxis) {
                margin.left += maxTickWidth + 8;
            }
            if (showCatAxis) {
                margin.bottom += catRow + grpRow;
            }
            if (showTotals) {
                margin.top += totalStyle.size + 4;
            }
        }

        let plotW = Math.max(10, width - margin.left - margin.right);
        let plotH = Math.max(10, height - margin.top - margin.bottom);

        // ---- bar sizing: fit everything, or fixed bar size with scrolling along the category axis
        const catPad = Math.min(0.8, s.layout.categoryPadding.value / 100);
        const catOuter = Math.min(0.4, s.layout.categoryPadding.value / 200);
        const grpPad = Math.min(0.8, s.layout.groupPadding.value / 100);
        const available = horizontal ? plotH : plotW;
        let bandLength = available;
        let scrolling = false;
        if (this.isFixedBarSize()) {
            // Invert d3's band-scale maths so each bar is exactly barSize pixels thick.
            const barSize = Math.max(2, Number(s.layout.barSize.value) || 24);
            const m = Math.max(1, model.groups.length);
            const n = Math.max(1, model.categories.length);
            const groupLen = barSize * Math.max(1, m - grpPad) / (1 - grpPad);
            bandLength = groupLen * Math.max(1, n - catPad + 2 * catOuter) / (1 - catPad);
            if (bandLength > available + 0.5) {
                scrolling = true;
                if (horizontal) { plotW = Math.max(10, plotW - SCROLLBAR); } else { plotH = Math.max(10, plotH - SCROLLBAR); }
            }
        }
        const gridExtent = Math.max(bandLength, available);

        // ---- place the scroll panel (plot + category axis) and the fixed value axis
        const legendTop = legendAtTop ? legendHeight : 0;
        if (horizontal) {
            this.scroller
                .style("left", "0px").style("top", `${margin.top}px`)
                .style("width", `${width}px`).style("height", `${plotH}px`)
                .style("overflow-x", "hidden").style("overflow-y", scrolling ? "auto" : "hidden");
            this.innerSvg
                .attr("width", width - (scrolling ? SCROLLBAR : 0))
                .attr("height", Math.max(plotH, bandLength));
            this.plotG.attr("transform", `translate(${margin.left}, 0)`);
            this.valueAxisG.attr("transform", `translate(${margin.left}, ${margin.top + plotH})`);
        } else {
            const panelH = height - legendHeight;
            this.scroller
                .style("left", `${margin.left}px`).style("top", `${legendTop}px`)
                .style("width", `${Math.max(0, width - margin.left)}px`).style("height", `${panelH}px`)
                .style("overflow-y", "hidden").style("overflow-x", scrolling ? "auto" : "hidden");
            this.innerSvg
                .attr("width", Math.max(width - margin.left, bandLength + margin.right))
                .attr("height", Math.max(0, panelH - (scrolling ? SCROLLBAR : 0)));
            this.plotG.attr("transform", `translate(0, ${margin.top - legendTop})`);
            this.valueAxisG.attr("transform", `translate(${margin.left}, ${margin.top})`);
        }
        this.scroller.classed("gsb-scrolling", scrolling);

        // ---- scales
        const valueLength = horizontal ? plotW : plotH;

        const categoryScale: ScaleBand<string> = scaleBand<string>()
            .domain(model.categories.map(c => c.key))
            .range([0, bandLength])
            .paddingInner(catPad)
            .paddingOuter(catOuter);

        const groupScale: ScaleBand<string> = scaleBand<string>()
            .domain(model.groups)
            .range([0, categoryScale.bandwidth()])
            .paddingInner(grpPad);

        const valueScale: ScaleLinear<number, number> = scaleLinear()
            .domain(valueDomain)
            .range(horizontal ? [0, valueLength] : [valueLength, 0])
            .nice(tickCount);

        // ---- gridlines & value axis
        const axisColor = fg || s.valueAxis.color.value.value;
        this.gridG.selectAll("*").remove();
        this.valueAxisG.selectAll("*").remove();
        const ticks = valueScale.ticks(tickCount);

        if (s.valueAxis.gridlines.value) {
            this.gridG.selectAll("line")
                .data(ticks)
                .join("line")
                .attr("class", d => d === 0 ? "gsb-zero" : null)
                .attr("x1", d => horizontal ? valueScale(d) : 0)
                .attr("x2", d => horizontal ? valueScale(d) : gridExtent)
                .attr("y1", d => horizontal ? 0 : valueScale(d))
                .attr("y2", d => horizontal ? gridExtent : valueScale(d))
                .attr("stroke", hc ? fg : "#E1DFDD")
                .attr("stroke-width", 1)
                .attr("shape-rendering", "crispEdges");
        }

        if (showValueAxis) {
            const axis = (horizontal ? axisBottom(valueScale) : axisLeft(valueScale))
                .tickValues(ticks)
                .tickFormat(d => fmtAxis(Number(d)))
                .tickSize(0)
                .tickPadding(6);
            this.valueAxisG.call(axis);
            this.valueAxisG.select(".domain").remove();
            this.valueAxisG.selectAll("text")
                .attr("fill", axisColor)
                .style("font-size", `${vaFs}px`)
                .style("font-family", FONT_FAMILY);
        }

        // ---- zero baseline
        this.gridG.append("line")
            .attr("x1", horizontal ? valueScale(0) : 0)
            .attr("x2", horizontal ? valueScale(0) : gridExtent)
            .attr("y1", horizontal ? 0 : valueScale(0))
            .attr("y2", horizontal ? gridExtent : valueScale(0))
            .attr("stroke", hc ? fg : "#A19F9D")
            .attr("stroke-width", 1)
            .attr("shape-rendering", "crispEdges");

        // ---- lay out segments
        // With no space between bars, bars and segments sit flush: snap every edge to whole pixels
        // so neighbours share an edge exactly, and drop the white segment outline (see "stroke" below).
        const flush = grpPad === 0;
        const snap = (v: number) => flush ? Math.round(v) : v;
        const toRect = (bandPos: number, bandSize: number, v0: number, v1: number) => {
            const a = snap(valueScale(v0));
            const b = snap(valueScale(v1));
            const p0 = snap(bandPos);
            const p1 = snap(bandPos + bandSize);
            return horizontal
                ? { x: Math.min(a, b), y: p0, width: Math.abs(b - a), height: p1 - p0 }
                : { x: p0, y: Math.min(a, b), width: p1 - p0, height: Math.abs(b - a) };
        };

        const laid: LaidOutSegment[] = [];
        const totals: { x: number; y: number; text: string; anchor: string; baseline: string }[] = [];
        const groupLabels: { pos: number; size: number; text: string }[] = [];

        let barOrdinal = 0;
        for (const cat of model.categories) {
            const catPos = categoryScale(cat.key);
            for (const bar of cat.bars) {
                const ordinal = barOrdinal++;
                const barPos = catPos + groupScale(bar.groupKey);
                const barSize = groupScale.bandwidth();
                bar.segments.forEach((seg, segOrdinal) => {
                    laid.push({
                        segment: seg,
                        barOrdinal: ordinal,
                        segOrdinal,
                        categoryLabel: cat.label,
                        groupLabel: bar.groupLabel,
                        barTotal: bar.total,
                        ...toRect(barPos, barSize, seg.start, seg.end)
                    });
                });
                if (showGroupLabels) {
                    groupLabels.push({ pos: barPos, size: barSize, text: bar.groupLabel });
                }
                const totalText = totalFormat(bar.total);
                // Skip totals that would collide with the neighbouring bar's total.
                const totalFits = horizontal
                    ? totalStyle.size <= groupScale.step()
                    : measureText(totalText, totalStyle) <= groupScale.step();
                if (showTotals && totalFits && bar.segments.length > 0) {
                    const text = totalText;
                    const negative = bar.total < 0 && bar.positiveExtent === 0;
                    const end = negative ? bar.negativeExtent : bar.positiveExtent;
                    const v = valueScale(end);
                    // Negative-only bars keep the automatic placement (below the column / left of the bar).
                    const align = negative ? "auto" : totalAlign;
                    if (horizontal) {
                        let x = v + (negative ? -4 : 4);
                        let anchor = negative ? "end" : "start";
                        if (align === "right" || align === "center") {
                            const rightX = plotW + totalsReserve;
                            if (align === "right") {
                                x = Math.max(v + 4 + measureText(text, totalStyle), rightX);
                                anchor = "end";
                            } else {
                                const half = measureText(text, totalStyle) / 2;
                                x = Math.max(v + 4 + half, (v + 4 + rightX) / 2);
                                anchor = "middle";
                            }
                        }
                        totals.push({ x, y: barPos + barSize / 2, text, anchor, baseline: "central" });
                    } else {
                        const x = align === "left" ? barPos : align === "right" ? barPos + barSize : barPos + barSize / 2;
                        const anchor = align === "left" ? "start" : align === "right" ? "end" : "middle";
                        totals.push({ x, y: v + (negative ? 4 : -4), text, anchor, baseline: negative ? "hanging" : "auto" });
                    }
                }
            }
        }

        // ---- bars
        const radius = Math.max(0, s.layout.cornerRadius.value);
        this.barsG.selectAll<SVGRectElement, LaidOutSegment>("rect.gsb-segment")
            .data(laid)
            .join("rect")
            .classed("gsb-segment", true)
            .attr("x", d => d.x)
            .attr("y", d => d.y)
            .attr("width", d => Math.max(0, d.width))
            .attr("height", d => Math.max(0, d.height))
            .attr("rx", Math.min(radius, groupScale.bandwidth() / 2))
            .attr("fill", d => this.styledFill(d.segment.color, this.groupStyleFor(d.groupLabel), needed))
            .attr("stroke", d => {
                if (hc) { return fg; }
                const style = this.groupStyleFor(d.groupLabel);
                if (style.pattern === "outline") { return applyShade(d.segment.color, style.shade); }
                return !flush && d.width > 3 && d.height > 3 ? "rgba(255,255,255,0.6)" : null;
            })
            // crispEdges stops anti-aliasing from showing hairline gaps between flush segments.
            .attr("shape-rendering", flush ? "crispEdges" : null)
            .attr("stroke-width", d => hc ? 2 : (this.groupStyleFor(d.groupLabel).pattern === "outline" ? 1.5 : 0.5))
            .attr("role", "option")
            .attr("aria-label", d => this.segmentAriaLabel(d, percent))
            .on("click", (event: MouseEvent, d) => {
                event.stopPropagation();
                this.focusBar = d.barOrdinal;
                this.focusSeg = d.segOrdinal;
                this.updateTabStops();
                this.selectSegment(d, event.ctrlKey || event.metaKey || event.shiftKey);
            })
            .on("keydown", (event: KeyboardEvent, d) => this.onSegmentKeyDown(event, d, horizontal))
            .on("focus", (event: FocusEvent, d) => {
                const r = (event.target as Element).getBoundingClientRect();
                this.tooltipService.show({
                    coordinates: [r.left + r.width / 2, r.top + r.height / 2],
                    isTouchEvent: false,
                    dataItems: this.tooltipItems(d, percent),
                    identities: [d.segment.selectionId]
                });
            })
            .on("blur", () => this.tooltipService.hide({ immediately: true, isTouchEvent: false }))
            .on("contextmenu", (event: MouseEvent, d) => {
                this.selectionManager.showContextMenu(d.segment.selectionId, { x: event.clientX, y: event.clientY }, "category");
                event.preventDefault();
                event.stopPropagation();
            })
            .on("mouseover mousemove", (event: MouseEvent, d) => {
                this.tooltipService.show({
                    coordinates: [event.clientX, event.clientY],
                    isTouchEvent: false,
                    dataItems: this.tooltipItems(d, percent),
                    identities: [d.segment.selectionId]
                });
            })
            .on("mouseout", () => this.tooltipService.hide({ immediately: false, isTouchEvent: false }));

        this.renderPatternDefs(needed);
        this.laidOut = laid;
        this.barsG.attr("role", "listbox").attr("aria-multiselectable", "true");
        this.updateTabStops();

        // ---- data labels
        this.labelsG.selectAll("*").remove();
        if (s.dataLabels.show.value) {
            const segmentLabels = laid
                .map(d => {
                    // In 100% stacked mode segment labels show each segment's share.
                    const text = percent ? formatPercent(d.segment.displayValue, shareDecimals) : segFormat(d.segment.value);
                    const fits = measureText(text, segStyle) + 4 <= d.width && segStyle.size + 2 <= d.height;
                    return fits ? { d, text } : null;
                })
                .filter(x => x !== null);
            styleText(
                this.labelsG.selectAll("text.gsb-seg-label")
                    .data(segmentLabels)
                    .join("text")
                    .classed("gsb-seg-label", true)
                    .attr("x", l => labelAlign === "left" ? l.d.x + 3
                        : labelAlign === "right" ? l.d.x + l.d.width - 3 : l.d.x + l.d.width / 2)
                    .attr("y", l => l.d.y + l.d.height / 2)
                    .attr("text-anchor", labelAlign === "left" ? "start" : labelAlign === "right" ? "end" : "middle")
                    .attr("dominant-baseline", "central")
                    .text(l => l.text),
                segStyle,
                (l: { d: LaidOutSegment }) => {
                    // White labels disappear on light or outlined scenario fills, so darken them there.
                    const style = this.groupStyleFor(l.d.groupLabel);
                    const light = style.pattern === "outline" || style.shade >= 45;
                    return !fg && light && /^#?f{3}(f{3})?$/i.test(segStyle.color) ? "#252423" : segStyle.color;
                });
        }
        if (showTotals) {
            styleText(
                this.labelsG.selectAll("text.gsb-total")
                    .data(totals)
                    .join("text")
                    .classed("gsb-total", true)
                    .attr("x", t => t.x)
                    .attr("y", t => t.y)
                    .attr("text-anchor", t => t.anchor)
                    .attr("dominant-baseline", t => t.baseline)
                    .text(t => t.text),
                totalStyle);
        }

        // ---- category axis (two-level: group labels + category labels)
        this.categoryAxisG.selectAll("*").remove();
        if (showCatAxis) {
            const ca = this.categoryAxisG;

            if (horizontal) {
                ca.attr("transform", null);
                styleText(
                    ca.selectAll("text.gsb-group-label")
                        .data(groupLabels)
                        .join("text")
                        .classed("gsb-group-label", true)
                        .attr("x", -6)
                        .attr("y", g => g.pos + g.size / 2)
                        .attr("text-anchor", "end")
                        .attr("dominant-baseline", "central")
                        .text(g => g.size >= grpStyle.size * 0.8 ? truncate(g.text, groupColWidth - 8, grpStyle) : ""),
                    grpStyle);

                styleText(
                    ca.selectAll("text.gsb-category-label")
                        .data(model.categories)
                        .join("text")
                        .classed("gsb-category-label", true)
                        .attr("x", -6 - groupColWidth - (showGroupLabels ? 4 : 0))
                        .attr("y", c => categoryScale(c.key) + categoryScale.bandwidth() / 2)
                        .attr("text-anchor", "end")
                        .attr("dominant-baseline", "central")
                        .text(c => truncate(c.label, categoryColWidth, catStyle)),
                    catStyle)
                    .append("title").text(c => c.label);
            } else {
                ca.attr("transform", `translate(0, ${plotH})`);

                styleText(
                    ca.selectAll("text.gsb-group-label")
                        .data(groupLabels)
                        .join("text")
                        .classed("gsb-group-label", true)
                        .attr("x", g => g.pos + g.size / 2)
                        .attr("y", 4)
                        .attr("text-anchor", "middle")
                        .attr("dominant-baseline", "hanging")
                        .text(g => truncate(g.text, g.size + groupScale.step() * groupScale.paddingInner(), grpStyle)),
                    grpStyle)
                    .append("title").text(g => g.text);

                styleText(
                    ca.selectAll("text.gsb-category-label")
                        .data(model.categories)
                        .join("text")
                        .classed("gsb-category-label", true)
                        .attr("x", c => categoryScale(c.key) + categoryScale.bandwidth() / 2)
                        .attr("y", 4 + grpRow)
                        .attr("text-anchor", "middle")
                        .attr("dominant-baseline", "hanging")
                        .text(c => truncate(c.label, categoryScale.step(), catStyle)),
                    catStyle)
                    .append("title").text(c => c.label);
            }

            // Separators between categories when bars are clustered.
            if (model.hasGroups && model.categories.length > 1) {
                const step = categoryScale.step();
                const gap = step - categoryScale.bandwidth();
                const seps = model.categories.slice(1).map(c => categoryScale(c.key) - gap / 2);
                const extent = horizontal
                    ? { a: -(groupColWidth + categoryColWidth + 12), b: 0 }
                    : { a: 0, b: catRow + grpRow };
                ca.selectAll("line.gsb-sep")
                    .data(seps)
                    .join("line")
                    .classed("gsb-sep", true)
                    .attr("x1", p => horizontal ? extent.a : p)
                    .attr("x2", p => horizontal ? extent.b : p)
                    .attr("y1", p => horizontal ? p : extent.a)
                    .attr("y2", p => horizontal ? p : extent.b)
                    .attr("stroke", hc ? fg : "#E1DFDD")
                    .attr("shape-rendering", "crispEdges");
            }
        }

        this.applySelectionStyles();
    }

    private culture(): string {
        return (this.host && this.host.locale) || "en-US";
    }

    private labelFormatOptions(f: LabelFormatSettings): LabelFormatOptions {
        const decimals = f.decimals.value;
        return {
            format: toLabelFormatType(f.format.value && f.format.value.value),
            customFormat: f.customFormat.value,
            percentFormat: !!f.percentFormat.value,
            thousands: f.thousands.value !== false,
            decimals: typeof decimals === "number" && isFinite(decimals) ? decimals : null,
            displayUnits: String((f.displayUnits.value && f.displayUnits.value.value) || "auto") as DisplayUnits
        };
    }

    private isFixedBarSize(): boolean {
        const item = this.formattingSettings.layout.barSizing.value;
        return !!item && item.value === "fixed";
    }

    private renderLegend(
        width: number, titleStyle: TextStyle, itemStyle: TextStyle, showTitle: boolean,
        showSeries: boolean, showGroups: boolean, needed: Map<string, PatternDef>,
        align: "left" | "center" | "right"
    ): number {
        this.legendG.selectAll("*").remove();
        let height = 0;
        const parts: SvgSel[] = [];
        if (showSeries) {
            const part = this.legendG.append("g");
            height = this.renderSeriesLegend(part, width, titleStyle, itemStyle, showTitle);
            parts.push(part);
        }
        if (showGroups) {
            const part = this.legendG.append("g");
            height += this.renderGroupLegend(part, width, titleStyle, itemStyle, showTitle, height, needed);
            parts.push(part);
        }
        // Items are laid out from the left; shift each legend block for centre / right placement.
        if (align !== "left") {
            for (const part of parts) {
                const box = part.node().getBBox();
                const dx = align === "center"
                    ? (width - box.width) / 2 - box.x
                    : width - 8 - (box.x + box.width);
                part.attr("transform", `translate(${Math.max(0, dx)}, 0)`);
            }
        }
        return height;
    }

    /** Second legend row: one neutral swatch per scenario, drawn in that scenario's style. */
    private renderGroupLegend(
        container: SvgSel, width: number, titleStyle: TextStyle, itemStyle: TextStyle, showTitle: boolean,
        top: number, needed: Map<string, PatternDef>
    ): number {
        const rowHeight = Math.max(LEGEND_SWATCH + 4, itemStyle.size, showTitle ? titleStyle.size : 0) + 8;
        const padX = 8;
        const gap = 16;
        const swatch = LEGEND_SWATCH + 4;
        const titleText = showTitle ? this.groupDisplayName : "";
        const titleWidth = titleText ? measureText(titleText, titleStyle) + 10 : 0;
        const items: { info: GroupInfo; x: number; row: number; label: string }[] = [];
        let x = padX + titleWidth;
        let row = 0;
        // Legend follows the displayed (sorted) order.
        this.model.groups.map(label => this.groupInfos.get(label)).filter(info => !!info).forEach(info => {
            const label = truncate(info.label, Math.max(40, width / 3), itemStyle);
            const w = swatch + 5 + measureText(label, itemStyle);
            if (x + w > width - padX && x > padX + titleWidth) {
                row += 1;
                x = padX + titleWidth;
            }
            items.push({ info, x, row, label });
            x += w + gap;
        });
        const visible = items.filter(i => i.row < 2);
        const rows = visible.length ? visible[visible.length - 1].row + 1 : 0;
        const y0 = top + 4;

        if (titleText) {
            styleText(container.append("text")
                .classed("gsb-legend-title", true)
                .attr("x", padX)
                .attr("y", y0 + rowHeight / 2)
                .attr("dominant-baseline", "central")
                .text(titleText), titleStyle);
        }

        const palette = this.host.colorPalette;
        const g = container.selectAll<SVGGElement, typeof visible[number]>("g.gsb-legend-group")
            .data(visible)
            .join("g")
            .classed("gsb-legend-group", true)
            .attr("transform", d => `translate(${d.x}, ${y0 + d.row * rowHeight})`)
            .attr("tabindex", 0)
            .attr("role", "button")
            .attr("aria-label", d => `${this.groupDisplayName}: ${d.info.label}`)
            .on("click", (event: MouseEvent, d) => {
                event.stopPropagation();
                this.selectGroup(d.info, event.ctrlKey || event.metaKey || event.shiftKey);
            })
            .on("keydown", (event: KeyboardEvent, d) => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    this.selectGroup(d.info, event.ctrlKey || event.metaKey || event.shiftKey);
                } else if (event.key === "Escape") {
                    this.clearSelection();
                }
            });
        g.append("rect")
            .attr("y", (rowHeight - swatch) / 2)
            .attr("width", swatch)
            .attr("height", swatch)
            .attr("rx", 2)
            .attr("fill", d => this.styledFill(SCENARIO_SWATCH, this.groupStyleFor(d.info.label), needed))
            .attr("stroke", d => palette.isHighContrast ? palette.foreground.value
                : (this.groupStyleFor(d.info.label).pattern === "outline" ? SCENARIO_SWATCH : null))
            .attr("stroke-width", 1.5);
        styleText(g.append("text")
            .attr("x", swatch + 5)
            .attr("y", rowHeight / 2)
            .attr("dominant-baseline", "central")
            .text(d => d.label), itemStyle)
            .append("title").text(d => d.info.label);

        return rows * rowHeight + 6;
    }

    private renderSeriesLegend(
        container: SvgSel, width: number, titleStyle: TextStyle, itemStyle: TextStyle, showTitle: boolean
    ): number {
        const model = this.model;
        const rowHeight = Math.max(LEGEND_SWATCH + 4, itemStyle.size, showTitle ? titleStyle.size : 0) + 8;
        const padX = 8;
        const gap = 16;

        // Lay out items, wrapping onto multiple rows (max 3 rows).
        const items: { name: string; color: string; x: number; row: number; label: string; index: number }[] = [];
        let x = padX;
        let row = 0;
        const titleText = showTitle && model.hasStacks ? this.stackDisplayName : "";
        const titleWidth = titleText ? measureText(titleText, titleStyle) + 10 : 0;
        x += titleWidth;
        model.series.forEach((s, index) => {
            const label = truncate(s.name, Math.max(40, width / 3), itemStyle);
            const w = LEGEND_SWATCH + 5 + measureText(label, itemStyle);
            if (x + w > width - padX && x > padX + titleWidth) {
                row += 1;
                x = padX + titleWidth;
            }
            items.push({ name: s.name, color: s.color, x, row, label, index });
            x += w + gap;
        });
        const visible = items.filter(i => i.row < 3);
        const rows = visible.length ? visible[visible.length - 1].row + 1 : 0;

        if (titleText) {
            styleText(container.append("text")
                .classed("gsb-legend-title", true)
                .attr("x", padX)
                .attr("y", 4 + rowHeight / 2)
                .attr("dominant-baseline", "central")
                .text(titleText), titleStyle);
        }
        const hc = this.host.colorPalette.isHighContrast;
        const g = container.selectAll<SVGGElement, typeof visible[number]>("g.gsb-legend-item")
            .data(visible)
            .join("g")
            .classed("gsb-legend-item", true)
            .attr("transform", d => `translate(${d.x}, ${4 + d.row * rowHeight})`)
            .attr("tabindex", 0)
            .attr("role", "button")
            .attr("aria-label", d => d.name)
            .on("click", (event: MouseEvent, d) => {
                event.stopPropagation();
                this.selectSeries(d.index, event.ctrlKey || event.metaKey || event.shiftKey);
            })
            .on("keydown", (event: KeyboardEvent, d) => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    this.selectSeries(d.index, event.ctrlKey || event.metaKey || event.shiftKey);
                } else if (event.key === "Escape") {
                    this.clearSelection();
                }
            });
        g.append("rect")
            .attr("y", (rowHeight - LEGEND_SWATCH) / 2)
            .attr("width", LEGEND_SWATCH)
            .attr("height", LEGEND_SWATCH)
            .attr("rx", 2)
            .attr("fill", d => hc ? this.host.colorPalette.background.value : d.color)
            .attr("stroke", hc ? this.host.colorPalette.foreground.value : null);
        styleText(g.append("text")
            .attr("x", LEGEND_SWATCH + 5)
            .attr("y", rowHeight / 2)
            .attr("dominant-baseline", "central")
            .text(d => d.label), itemStyle)
            .append("title").text(d => d.name);

        return rows * rowHeight + 8;
    }

    private tooltipItems(d: LaidOutSegment, percent: boolean): VisualTooltipDataItem[] {
        const model = this.model;
        const items: VisualTooltipDataItem[] = [];
        if (d.categoryLabel) {
            items.push({ displayName: this.categoryDisplayName, value: d.categoryLabel });
        }
        if (model.hasGroups) {
            items.push({ displayName: this.groupDisplayName, value: d.groupLabel });
        }
        if (model.hasStacks) {
            items.push({ displayName: this.stackDisplayName, value: d.segment.seriesName, color: d.segment.color });
        }
        items.push({
            displayName: model.measureName,
            value: this.modelValue(d.segment.value),
            color: model.hasStacks ? undefined : d.segment.color
        });
        if (percent) {
            items.push({ displayName: this.t("Tooltip_PercentOfBar", "% of bar"), value: formatPercent(d.segment.displayValue, 1) });
        }
        if (model.hasStacks) {
            items.push({ displayName: this.t("Tooltip_BarTotal", "Bar total"), value: this.modelValue(d.barTotal) });
        }
        return items;
    }

    private t(key: string, fallback: string): string {
        const text = this.localization ? this.localization.getDisplayName(key) : null;
        return text && text !== key ? text : fallback;
    }

    private segmentAriaLabel(d: LaidOutSegment, percent: boolean): string {
        const model = this.model;
        const parts: string[] = [];
        if (d.categoryLabel) { parts.push(d.categoryLabel); }
        if (model.hasGroups) { parts.push(d.groupLabel); }
        if (model.hasStacks) { parts.push(d.segment.seriesName); }
        let value = `${model.measureName} ${this.modelValue(d.segment.value)}`;
        if (percent) {
            value += ` (${formatPercent(d.segment.displayValue, 1)})`;
        }
        return `${parts.join(", ")}: ${value}`;
    }

    // ------------------------------------------------------------ keyboard

    /** Roving tab index: only the focused segment is in the tab order. */
    private updateTabStops(): void {
        const target = this.findSegment(this.focusBar, this.focusSeg) || this.laidOut[0];
        if (target) {
            this.focusBar = target.barOrdinal;
            this.focusSeg = target.segOrdinal;
        }
        this.barsG.selectAll<SVGRectElement, LaidOutSegment>("rect.gsb-segment")
            .attr("tabindex", d => d === target ? 0 : -1);
    }

    private findSegment(bar: number, seg: number): LaidOutSegment | undefined {
        const inBar = this.laidOut.filter(d => d.barOrdinal === bar);
        if (inBar.length === 0) {
            return undefined;
        }
        return inBar[Math.max(0, Math.min(seg, inBar.length - 1))];
    }

    private onSegmentKeyDown(event: KeyboardEvent, d: LaidOutSegment, horizontal: boolean): void {
        const lastBar = this.laidOut.length ? this.laidOut[this.laidOut.length - 1].barOrdinal : 0;
        // Arrows along the category axis move between bars, arrows along the value axis move within a stack.
        const nextBar = horizontal ? "ArrowDown" : "ArrowRight";
        const prevBar = horizontal ? "ArrowUp" : "ArrowLeft";
        const nextSeg = horizontal ? "ArrowRight" : "ArrowUp";
        const prevSeg = horizontal ? "ArrowLeft" : "ArrowDown";

        let bar = d.barOrdinal;
        let seg = d.segOrdinal;
        switch (event.key) {
            case nextBar: bar = Math.min(lastBar, bar + 1); break;
            case prevBar: bar = Math.max(0, bar - 1); break;
            case nextSeg: seg = seg + 1; break;
            case prevSeg: seg = Math.max(0, seg - 1); break;
            case "Home": bar = 0; seg = 0; break;
            case "End": bar = lastBar; seg = 0; break;
            case "Enter":
            case " ":
                event.preventDefault();
                this.selectSegment(d, event.ctrlKey || event.metaKey || event.shiftKey);
                return;
            case "Escape":
                this.clearSelection();
                return;
            default:
                return;
        }
        event.preventDefault();
        const target = this.findSegment(bar, seg);
        if (!target) {
            return;
        }
        this.focusBar = target.barOrdinal;
        this.focusSeg = target.segOrdinal;
        this.updateTabStops();
        const node = this.barsG.selectAll<SVGRectElement, LaidOutSegment>("rect.gsb-segment")
            .filter(x => x === target).node();
        if (node) {
            node.focus();
        }
    }

    // ----------------------------------------------------------- selection

    private selectSegment(d: LaidOutSegment, multi: boolean): void {
        if (!this.allowInteractions()) { return; }
        this.selectionManager.select(d.segment.selectionId, multi).then(() => this.applySelectionStyles());
    }

    private selectSeries(index: number, multi: boolean): void {
        if (!this.allowInteractions() || !this.model) { return; }
        this.selectionManager.select(this.model.series[index].selectionId, multi)
            .then(() => this.applySelectionStyles());
    }

    private selectGroup(info: GroupInfo, multi: boolean): void {
        if (!this.allowInteractions()) { return; }
        this.selectionManager.select(info.selectionId, multi).then(() => this.applySelectionStyles());
    }

    private clearSelection(): void {
        if (!this.allowInteractions()) { return; }
        this.selectionManager.clear().then(() => this.applySelectionStyles());
    }

    private allowInteractions(): boolean {
        const caps = this.host.hostCapabilities;
        return !caps || caps.allowInteractions !== false;
    }

    private applySelectionStyles(): void {
        const model = this.model;
        if (!model) {
            return;
        }
        const selected = this.selectionManager.getSelectionIds() as ISelectionId[];
        const hasSelection = selected.length > 0;
        const isSelected = (d: LaidOutSegment) => {
            const groupId = this.groupInfos.get(d.groupLabel)?.selectionId;
            return selected.some(id => id.equals(d.segment.selectionId)
                || id.equals(model.series[d.segment.seriesIndex].selectionId)
                || (!!groupId && id.equals(groupId)));
        };

        this.barsG.selectAll<SVGRectElement, LaidOutSegment>("rect.gsb-segment")
            .attr("aria-selected", d => hasSelection && isSelected(d) ? "true" : "false")
            .style("fill-opacity", d => {
                if (hasSelection) {
                    return isSelected(d) ? 1 : 0.35;
                }
                return d.segment.highlighted ? 1 : 0.35;
            });

        // Each legend dims only when something from that legend is selected.
        const seriesSelected = (i: number) => selected.some(id => id.equals(model.series[i].selectionId));
        const anySeries = model.series.some((_, i) => seriesSelected(i));
        this.legendG.selectAll<SVGGElement, { index: number }>("g.gsb-legend-item")
            .attr("aria-pressed", d => seriesSelected(d.index) ? "true" : "false")
            .style("opacity", d => !anySeries || seriesSelected(d.index) ? 1 : 0.5);

        const groupSelected = (info: GroupInfo) => selected.some(id => id.equals(info.selectionId));
        const anyGroup = Array.from(this.groupInfos.values()).some(groupSelected);
        this.legendG.selectAll<SVGGElement, { info: GroupInfo }>("g.gsb-legend-group")
            .attr("aria-pressed", d => groupSelected(d.info) ? "true" : "false")
            .style("opacity", d => !anyGroup || groupSelected(d.info) ? 1 : 0.5);
    }
}

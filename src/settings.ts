"use strict";

import powerbi from "powerbi-visuals-api";
import { formattingSettings } from "powerbi-visuals-utils-formattingmodel";

import FormattingSettingsCard = formattingSettings.SimpleCard;
import FormattingSettingsSlice = formattingSettings.Slice;
import FormattingSettingsModel = formattingSettings.Model;

const orientationItems: powerbi.IEnumMember[] = [
    { value: "vertical", displayName: "Vertical (columns)" },
    { value: "horizontal", displayName: "Horizontal (bars)" }
];

const stackModeItems: powerbi.IEnumMember[] = [
    { value: "stacked", displayName: "Stacked" },
    { value: "percent", displayName: "100% stacked" }
];

const legendPositionItems: powerbi.IEnumMember[] = [
    { value: "topLeft", displayName: "Top left" },
    { value: "topCenter", displayName: "Top center" },
    { value: "topRight", displayName: "Top right" },
    { value: "bottomLeft", displayName: "Bottom left" },
    { value: "bottomCenter", displayName: "Bottom center" },
    { value: "bottomRight", displayName: "Bottom right" }
];

/** Reports saved before the six positions existed stored "top" / "bottom"; both were left-aligned. */
export function legendPlacement(value: unknown): { atTop: boolean; align: "left" | "center" | "right" } {
    const v = String(value || "topLeft");
    const atTop = v === "top" || v.indexOf("top") === 0;
    const align = /Center$/.test(v) ? "center" : /Right$/.test(v) ? "right" : "left";
    return { atTop, align };
}

const displayUnitItems: powerbi.IEnumMember[] = [
    { value: "auto", displayName: "Auto" },
    { value: "none", displayName: "None" },
    { value: "thousands", displayName: "Thousands" },
    { value: "millions", displayName: "Millions" },
    { value: "billions", displayName: "Billions" }
];

const groupStyleModeItems: powerbi.IEnumMember[] = [
    { value: "both", displayName: "Shades + patterns" },
    { value: "shades", displayName: "Shades only" },
    { value: "patterns", displayName: "Patterns only" },
    { value: "off", displayName: "Off" }
];

export const shadeDirectionItems: powerbi.IEnumMember[] = [
    { value: "auto", displayName: "Auto" },
    { value: "none", displayName: "None" },
    { value: "lighter", displayName: "Lighter" },
    { value: "darker", displayName: "Darker" }
];

export const patternItems: powerbi.IEnumMember[] = [
    { value: "auto", displayName: "Auto" },
    { value: "solid", displayName: "Solid" },
    { value: "diagonal", displayName: "Diagonal stripes" },
    { value: "crosshatch", displayName: "Crosshatch" },
    { value: "dots", displayName: "Dots" },
    { value: "horizontal", displayName: "Horizontal lines" },
    { value: "outline", displayName: "Outline" }
];

export const DEFAULT_FONT_FAMILY = "'Segoe UI', wf_segoe-ui_normal, helvetica, arial, sans-serif";

export interface TextStyle {
    family: string;
    size: number;
    bold: boolean;
    italic: boolean;
    underline: boolean;
    color: string;
}

/**
 * A Power BI font control (family, size, bold, italic, underline). With a prefix, property names
 * become e.g. "totalFontSize"; without one they are "fontSize", "bold", ... as in capabilities.json.
 */
function fontControl(prefix: string, size: number, bold = false): formattingSettings.FontControl {
    const n = (base: string) => prefix ? prefix + base[0].toUpperCase() + base.slice(1) : base;
    return new formattingSettings.FontControl({
        name: n("font"),
        displayName: "Font", displayNameKey: "Font",
        fontFamily: new formattingSettings.FontPicker({ name: n("fontFamily"), value: DEFAULT_FONT_FAMILY }),
        fontSize: new formattingSettings.NumUpDown({ name: n("fontSize"), value: size }),
        bold: new formattingSettings.ToggleSwitch({ name: n("bold"), value: bold }),
        italic: new formattingSettings.ToggleSwitch({ name: n("italic"), value: false }),
        underline: new formattingSettings.ToggleSwitch({ name: n("underline"), value: false })
    });
}

function colorPicker(name: string, color: string, displayName = "Color", displayNameKey = "TextColor"): formattingSettings.ColorPicker {
    return new formattingSettings.ColorPicker({ name, displayName, displayNameKey, value: { value: color } });
}

export function textStyle(font: formattingSettings.FontControl, color: formattingSettings.ColorPicker): TextStyle {
    return {
        family: font.fontFamily.value || DEFAULT_FONT_FAMILY,
        size: Math.max(4, Number(font.fontSize.value) || 10),
        bold: !!(font.bold && font.bold.value),
        italic: !!(font.italic && font.italic.value),
        underline: !!(font.underline && font.underline.value),
        color: (color.value && color.value.value) || "#252423"
    };
}

const labelFormatItems: powerbi.IEnumMember[] = [
    { value: "general", displayName: "General" },
    { value: "whole", displayName: "Whole number" },
    { value: "decimal", displayName: "Decimal number" },
    { value: "currency", displayName: "Currency" },
    { value: "percent", displayName: "Percentage" },
    { value: "scientific", displayName: "Scientific" },
    { value: "custom", displayName: "Custom" }
];

const labelUnitItems: powerbi.IEnumMember[] = [
    { value: "auto", displayName: "Auto" },
    { value: "none", displayName: "None" },
    { value: "thousands", displayName: "Thousands" },
    { value: "millions", displayName: "Millions" },
    { value: "billions", displayName: "Billions" }
];

/**
 * Number format options for one label type, like Power BI's "Format options". With a prefix the
 * property names become e.g. "totalFormat"; without one they are "format", "decimals", ...
 */
export class LabelFormatSettings {
    format: formattingSettings.ItemDropdown;
    customFormat: formattingSettings.TextInput;
    percentFormat: formattingSettings.ToggleSwitch;
    thousands: formattingSettings.ToggleSwitch;
    decimals: formattingSettings.NumUpDown;
    displayUnits: formattingSettings.ItemDropdown;
    group: formattingSettings.Group;

    constructor(prefix: string, groupName: string, displayName: string, displayNameKey: string) {
        const n = (base: string) => prefix ? prefix + base[0].toUpperCase() + base.slice(1) : base;
        this.format = new formattingSettings.ItemDropdown({
            name: n("format"), displayName: "Format", displayNameKey: "LabelFormat_Format",
            items: labelFormatItems, value: labelFormatItems[0]
        });
        this.customFormat = new formattingSettings.TextInput({
            name: n("customFormat"), displayName: "Custom format", displayNameKey: "LabelFormat_Custom",
            description: "A Power BI format string, e.g. $#,0.0 or 0.0%", descriptionKey: "LabelFormat_CustomHelp",
            placeholder: "#,0.0", value: ""
        });
        this.percentFormat = new formattingSettings.ToggleSwitch({
            name: n("percentFormat"), displayName: "Percentage format", displayNameKey: "LabelFormat_Percent", value: false
        });
        this.thousands = new formattingSettings.ToggleSwitch({
            name: n("thousands"), displayName: "Thousands separator", displayNameKey: "LabelFormat_Thousands", value: true
        });
        // Empty (null) means Auto, as in Power BI's own Decimal places box.
        this.decimals = new formattingSettings.NumUpDown({
            name: n("decimals"), displayName: "Decimal places", displayNameKey: "Decimals",
            value: null as unknown as number,
            options: {
                minValue: { type: powerbi.visuals.ValidatorType.Min, value: 0 },
                maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 10 }
            }
        });
        this.displayUnits = new formattingSettings.ItemDropdown({
            name: n("displayUnits"), displayName: "Display units", displayNameKey: "DisplayUnits",
            items: labelUnitItems, value: labelUnitItems[0]
        });
        this.group = new formattingSettings.Group({
            name: groupName, displayName, displayNameKey,
            slices: [this.format, this.customFormat, this.percentFormat, this.thousands, this.decimals, this.displayUnits]
        });
    }

    /** Shows only the options that apply to the chosen format. */
    updateVisibility(): void {
        const fmt = String(this.format.value && this.format.value.value);
        this.customFormat.visible = fmt === "custom";
        this.percentFormat.visible = fmt === "general" || fmt === "whole" || fmt === "decimal";
        const unitless = fmt === "custom" || fmt === "percent" || fmt === "scientific" || (this.percentFormat.visible && this.percentFormat.value);
        this.displayUnits.visible = !unitless;
        this.thousands.visible = fmt !== "custom" && fmt !== "scientific";
        this.decimals.visible = fmt !== "custom";
    }
}

const labelAlignItems: powerbi.IEnumMember[] = [
    { value: "left", displayName: "Left" },
    { value: "center", displayName: "Center" },
    { value: "right", displayName: "Right" }
];

const totalAlignItems: powerbi.IEnumMember[] = [
    { value: "auto", displayName: "Auto" },
    { value: "left", displayName: "Left" },
    { value: "center", displayName: "Center" },
    { value: "right", displayName: "Right" }
];

const barSizingItems: powerbi.IEnumMember[] = [
    { value: "fit", displayName: "Fit to visual" },
    { value: "fixed", displayName: "Fixed size (scroll)" }
];

const sortItems: powerbi.IEnumMember[] = [
    { value: "data", displayName: "Data order" },
    { value: "nameAsc", displayName: "Name A→Z" },
    { value: "nameDesc", displayName: "Name Z→A" },
    { value: "totalDesc", displayName: "Total high→low" },
    { value: "totalAsc", displayName: "Total low→high" },
    { value: "custom", displayName: "Custom" }
];

/** One Sort section: a "Sort by" dropdown plus a custom-order text box shown for "Custom". */
class SortSection {
    sortBy: formattingSettings.ItemDropdown;
    custom: formattingSettings.TextInput;
    group: formattingSettings.Group;

    constructor(prefix: string, displayName: string, displayNameKey: string, placeholder: string) {
        this.sortBy = new formattingSettings.ItemDropdown({
            name: `${prefix}Sort`,
            displayName: "Sort by", displayNameKey: "Sort_By",
            items: sortItems,
            value: sortItems[0]
        });
        this.custom = new formattingSettings.TextInput({
            name: `${prefix}Custom`,
            displayName: "Custom order", displayNameKey: "Sort_Custom",
            description: "Names separated by commas. Names you leave out follow in data order.",
            descriptionKey: "Sort_CustomHelp",
            placeholder,
            value: ""
        });
        this.group = new formattingSettings.Group({
            name: `${prefix}SortGroup`, displayName, displayNameKey,
            slices: [this.sortBy, this.custom]
        });
    }
}

export class SortCard extends formattingSettings.CompositeCard {
    axis = new SortSection("axis", "Axis", "Role_Axis", "e.g. FY2026, FY2025, FY2024");
    groupField = new SortSection("group", "Group", "Sort_Group", "e.g. Budget, Actual, Forecast");
    stack = new SortSection("stack", "Stack", "Sort_Stack", "e.g. North, South, East, West");

    name: string = "sort";
    displayName: string = "Sort";
    displayNameKey: string = "Card_Sort";
    groups: Array<formattingSettings.Group> = [this.axis.group, this.groupField.group, this.stack.group];
}

class GeneralCard extends FormattingSettingsCard {
    orientation = new formattingSettings.ItemDropdown({
        name: "orientation",
        displayName: "Orientation", displayNameKey: "Orientation",
        items: orientationItems,
        value: orientationItems[0]
    });

    stackMode = new formattingSettings.ItemDropdown({
        name: "stackMode",
        displayName: "Stack mode", displayNameKey: "StackMode",
        items: stackModeItems,
        value: stackModeItems[0]
    });

    name: string = "general";
    displayName: string = "Chart type";
    displayNameKey: string = "Card_General";
    slices: Array<FormattingSettingsSlice> = [this.orientation, this.stackMode];
}

/** Per-series colours. Slices are generated at runtime, one per stack series. */
export class DataPointCard extends FormattingSettingsCard {
    name: string = "dataPoint";
    displayName: string = "Series colors";
    displayNameKey: string = "Card_Colors";
    slices: Array<FormattingSettingsSlice> = [];
}

class LayoutCard extends FormattingSettingsCard {
    categoryPadding = new formattingSettings.Slider({
        name: "categoryPadding",
        displayName: "Space between categories (%)", displayNameKey: "CategoryPadding",
        value: 20,
        options: {
            minValue: { type: powerbi.visuals.ValidatorType.Min, value: 0 },
            maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 80 }
        }
    });

    groupPadding = new formattingSettings.Slider({
        name: "groupPadding",
        displayName: "Space between bars (%)", displayNameKey: "GroupPadding",
        value: 8,
        options: {
            minValue: { type: powerbi.visuals.ValidatorType.Min, value: 0 },
            maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 80 }
        }
    });

    cornerRadius = new formattingSettings.NumUpDown({
        name: "cornerRadius",
        displayName: "Bar corner radius (px)", displayNameKey: "CornerRadius",
        value: 0,
        options: {
            minValue: { type: powerbi.visuals.ValidatorType.Min, value: 0 },
            maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 20 }
        }
    });

    barSizing = new formattingSettings.ItemDropdown({
        name: "barSizing",
        displayName: "Bar sizing", displayNameKey: "BarSizing",
        items: barSizingItems,
        value: barSizingItems[0]
    });

    barSize = new formattingSettings.NumUpDown({
        name: "barSize",
        displayName: "Column width / bar height (px)", displayNameKey: "BarSize",
        value: 24,
        options: {
            minValue: { type: powerbi.visuals.ValidatorType.Min, value: 2 },
            maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 300 }
        }
    });

    name: string = "layout";
    displayName: string = "Spacing";
    displayNameKey: string = "Card_Layout";
    slices: Array<FormattingSettingsSlice> = [
        this.barSizing, this.barSize, this.categoryPadding, this.groupPadding, this.cornerRadius
    ];
}

class LegendCard extends formattingSettings.CompositeCard {
    show = new formattingSettings.ToggleSwitch({ name: "show", displayName: "Show", displayNameKey: "Show", value: true });

    position = new formattingSettings.ItemDropdown({
        name: "position",
        displayName: "Position", displayNameKey: "Position",
        items: legendPositionItems,
        value: legendPositionItems[0]
    });

    showTitle = new formattingSettings.ToggleSwitch({ name: "showTitle", displayName: "Title", displayNameKey: "ShowTitle", value: true });
    titleFont = fontControl("title", 10, true);
    titleColor = colorPicker("titleColor", "#605E5C");

    font = fontControl("", 10);
    color = colorPicker("color", "#605E5C");

    options = new formattingSettings.Group({
        name: "legendOptions", displayName: "Options", displayNameKey: "Group_Options",
        slices: [this.position]
    });
    title = new formattingSettings.Group({
        name: "legendTitle", displayName: "Title", displayNameKey: "Group_LegendTitle",
        topLevelSlice: this.showTitle,
        slices: [this.titleFont, this.titleColor]
    });
    items = new formattingSettings.Group({
        name: "legendItems", displayName: "Items", displayNameKey: "Group_LegendItems",
        slices: [this.font, this.color]
    });

    topLevelSlice = this.show;
    name: string = "legend";
    displayName: string = "Legend";
    displayNameKey: string = "Card_Legend";
    groups: Array<formattingSettings.Group> = [this.options, this.title, this.items];
}

class CategoryAxisCard extends formattingSettings.CompositeCard {
    show = new formattingSettings.ToggleSwitch({ name: "show", displayName: "Show", displayNameKey: "Show", value: true });

    font = fontControl("", 10, true);
    color = colorPicker("color", "#605E5C");

    showGroupLabels = new formattingSettings.ToggleSwitch({
        name: "showGroupLabels",
        displayName: "Show group labels", displayNameKey: "ShowGroupLabels",
        value: true
    });
    groupFont = fontControl("group", 9);
    groupColor = colorPicker("groupColor", "#605E5C");

    categoryLabels = new formattingSettings.Group({
        name: "categoryLabels", displayName: "Category labels", displayNameKey: "Group_CategoryLabels",
        slices: [this.font, this.color]
    });
    groupLabels = new formattingSettings.Group({
        name: "groupLabels", displayName: "Group labels", displayNameKey: "Group_GroupLabels",
        topLevelSlice: this.showGroupLabels,
        slices: [this.groupFont, this.groupColor]
    });

    topLevelSlice = this.show;
    name: string = "categoryAxis";
    displayName: string = "Category axis";
    displayNameKey: string = "Card_CategoryAxis";
    groups: Array<formattingSettings.Group> = [this.categoryLabels, this.groupLabels];
}

class ValueAxisCard extends FormattingSettingsCard {
    show = new formattingSettings.ToggleSwitch({ name: "show", displayName: "Show", displayNameKey: "Show", value: true });

    gridlines = new formattingSettings.ToggleSwitch({ name: "gridlines", displayName: "Gridlines", displayNameKey: "Gridlines", value: true });

    displayUnits = new formattingSettings.ItemDropdown({
        name: "displayUnits",
        displayName: "Display units", displayNameKey: "DisplayUnits",
        items: displayUnitItems,
        value: displayUnitItems[0]
    });

    decimals = new formattingSettings.NumUpDown({
        name: "decimals",
        displayName: "Decimal places", displayNameKey: "Decimals",
        value: 1,
        options: {
            minValue: { type: powerbi.visuals.ValidatorType.Min, value: 0 },
            maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 6 }
        }
    });

    fontSize = new formattingSettings.NumUpDown({ name: "fontSize", displayName: "Text size", displayNameKey: "TextSize", value: 10 });

    color = new formattingSettings.ColorPicker({ name: "color", displayName: "Text color", displayNameKey: "TextColor", value: { value: "#605E5C" } });

    topLevelSlice = this.show;
    name: string = "valueAxis";
    displayName: string = "Value axis";
    displayNameKey: string = "Card_ValueAxis";
    slices: Array<FormattingSettingsSlice> = [this.gridlines, this.displayUnits, this.decimals, this.fontSize, this.color];
}

class DataLabelsCard extends formattingSettings.CompositeCard {
    show = new formattingSettings.ToggleSwitch({ name: "show", displayName: "Show segment labels", displayNameKey: "ShowSegmentLabels", value: false });
    font = fontControl("", 9);
    color = colorPicker("color", "#FFFFFF", "Segment label color", "SegmentLabelColor");
    align = new formattingSettings.ItemDropdown({
        name: "align", displayName: "Alignment", displayNameKey: "Align",
        items: labelAlignItems, value: labelAlignItems[1]
    });

    showTotals = new formattingSettings.ToggleSwitch({
        name: "showTotals",
        displayName: "Show bar totals", displayNameKey: "ShowTotals",
        value: false
    });
    totalFont = fontControl("total", 9, true);
    totalColor = colorPicker("totalColor", "#252423", "Total label color", "TotalLabelColor");
    totalAlign = new formattingSettings.ItemDropdown({
        name: "totalAlign", displayName: "Alignment", displayNameKey: "Align",
        items: totalAlignItems, value: totalAlignItems[0]
    });

    segments = new formattingSettings.Group({
        name: "segmentLabels", displayName: "Segment labels", displayNameKey: "Group_SegmentLabels",
        topLevelSlice: this.show,
        slices: [this.font, this.color, this.align]
    });
    totals = new formattingSettings.Group({
        name: "barTotals", displayName: "Bar totals", displayNameKey: "Group_BarTotals",
        topLevelSlice: this.showTotals,
        slices: [this.totalFont, this.totalColor, this.totalAlign]
    });

    name: string = "dataLabels";
    displayName: string = "Data labels";
    displayNameKey: string = "Card_DataLabels";
    segmentFormat = new LabelFormatSettings("", "segmentFormat", "Segment label format", "Group_SegmentFormat");
    totalFormat = new LabelFormatSettings("total", "totalFormat", "Bar total format", "Group_TotalFormat");

    groups: Array<formattingSettings.Group> = [this.segments, this.segmentFormat.group, this.totals, this.totalFormat.group];
}

/**
 * Scenario styles. The top group holds the overall style; one group per Group (scenario) value is
 * added at runtime with pattern and lighten slices bound to that scenario's selector.
 */
export class GroupStyleCard extends formattingSettings.CompositeCard {
    mode = new formattingSettings.ItemDropdown({
        name: "mode",
        displayName: "Style", displayNameKey: "GroupStyle_Mode",
        items: groupStyleModeItems,
        value: groupStyleModeItems[0]
    });

    showLegend = new formattingSettings.ToggleSwitch({
        name: "showLegend",
        displayName: "Show scenario legend", displayNameKey: "GroupStyle_ShowLegend",
        value: true
    });

    general = new formattingSettings.Group({
        name: "groupStyleGeneral",
        displayName: "Style", displayNameKey: "GroupStyle_Mode",
        slices: [this.mode, this.showLegend]
    });

    name: string = "groupStyle";
    displayName: string = "Scenario styles";
    displayNameKey: string = "Card_GroupStyle";
    groups: Array<formattingSettings.Group> = [this.general];
}

const enumKeyMaps: [powerbi.IEnumMember[], { [value: string]: string }][] = [
    [orientationItems, { vertical: "Orientation_Vertical", horizontal: "Orientation_Horizontal" }],
    [stackModeItems, { stacked: "StackMode_Stacked", percent: "StackMode_Percent" }],
    [legendPositionItems, {
        topLeft: "Position_TopLeft", topCenter: "Position_TopCenter", topRight: "Position_TopRight",
        bottomLeft: "Position_BottomLeft", bottomCenter: "Position_BottomCenter", bottomRight: "Position_BottomRight"
    }],
    [barSizingItems, { fit: "BarSizing_Fit", fixed: "BarSizing_Fixed" }],
    [labelFormatItems, {
        general: "LabelFormat_General", whole: "LabelFormat_Whole", decimal: "LabelFormat_Decimal", currency: "LabelFormat_Currency",
        percent: "LabelFormat_Percentage", scientific: "LabelFormat_Scientific", custom: "Sort_CustomOption"
    }],
    [labelUnitItems, { auto: "Units_Auto", none: "Units_None", thousands: "Units_Thousands", millions: "Units_Millions", billions: "Units_Billions" }],
    [labelAlignItems, { left: "Align_Left", center: "Align_Center", right: "Align_Right" }],
    [totalAlignItems, { auto: "Align_Auto", left: "Align_Left", center: "Align_Center", right: "Align_Right" }],
    [sortItems, {
        data: "Sort_Data", nameAsc: "Sort_NameAsc", nameDesc: "Sort_NameDesc",
        totalDesc: "Sort_TotalDesc", totalAsc: "Sort_TotalAsc", custom: "Sort_CustomOption"
    }],
    [shadeDirectionItems, { auto: "Shade_Auto", none: "Shade_None", lighter: "Shade_Lighter", darker: "Shade_Darker" }],
    [displayUnitItems, { auto: "Units_Auto", none: "Units_None", thousands: "Units_Thousands", millions: "Units_Millions", billions: "Units_Billions" }],
    [groupStyleModeItems, { both: "GroupStyle_Both", shades: "GroupStyle_Shades", patterns: "GroupStyle_Patterns", off: "GroupStyle_Off" }],
    [patternItems, {
        auto: "Pattern_Auto", solid: "Pattern_Solid", diagonal: "Pattern_Diagonal", crosshatch: "Pattern_Crosshatch",
        dots: "Pattern_Dots", horizontal: "Pattern_Horizontal", outline: "Pattern_Outline"
    }]
];

/** The formatting-model utils do not localize dropdown items, so we do it here. */
export function localizeEnumItems(localizationManager: powerbi.extensibility.ILocalizationManager): void {
    for (const [items, keys] of enumKeyMaps) {
        for (const item of items) {
            const key = keys[String(item.value)];
            const text = key && localizationManager.getDisplayName(key);
            if (text && text !== key) {
                item.displayName = text;
            }
        }
    }
}

export class VisualFormattingSettingsModel extends FormattingSettingsModel {
    general = new GeneralCard();
    dataPoint = new DataPointCard();
    groupStyle = new GroupStyleCard();
    sort = new SortCard();
    layout = new LayoutCard();
    legend = new LegendCard();
    categoryAxis = new CategoryAxisCard();
    valueAxis = new ValueAxisCard();
    dataLabels = new DataLabelsCard();

    cards = [this.general, this.dataPoint, this.groupStyle, this.sort, this.layout, this.legend, this.categoryAxis, this.valueAxis, this.dataLabels];
}

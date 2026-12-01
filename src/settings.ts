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

    name: string = "layout";
    displayName: string = "Spacing";
    displayNameKey: string = "Card_Layout";
    slices: Array<FormattingSettingsSlice> = [this.categoryPadding, this.groupPadding, this.cornerRadius];
}

class LegendCard extends FormattingSettingsCard {
    show = new formattingSettings.ToggleSwitch({ name: "show", displayName: "Show", displayNameKey: "Show", value: true });

    position = new formattingSettings.ItemDropdown({
        name: "position",
        displayName: "Position", displayNameKey: "Position",
        items: legendPositionItems,
        value: legendPositionItems[0]
    });

    fontSize = new formattingSettings.NumUpDown({ name: "fontSize", displayName: "Text size", displayNameKey: "TextSize", value: 10 });

    color = new formattingSettings.ColorPicker({ name: "color", displayName: "Text color", displayNameKey: "TextColor", value: { value: "#605E5C" } });

    topLevelSlice = this.show;
    name: string = "legend";
    displayName: string = "Legend";
    displayNameKey: string = "Card_Legend";
    slices: Array<FormattingSettingsSlice> = [this.position, this.fontSize, this.color];
}

class CategoryAxisCard extends FormattingSettingsCard {
    show = new formattingSettings.ToggleSwitch({ name: "show", displayName: "Show", displayNameKey: "Show", value: true });

    showGroupLabels = new formattingSettings.ToggleSwitch({
        name: "showGroupLabels",
        displayName: "Show group labels", displayNameKey: "ShowGroupLabels",
        value: true
    });

    fontSize = new formattingSettings.NumUpDown({ name: "fontSize", displayName: "Text size", displayNameKey: "TextSize", value: 10 });

    color = new formattingSettings.ColorPicker({ name: "color", displayName: "Text color", displayNameKey: "TextColor", value: { value: "#605E5C" } });

    topLevelSlice = this.show;
    name: string = "categoryAxis";
    displayName: string = "Category axis";
    displayNameKey: string = "Card_CategoryAxis";
    slices: Array<FormattingSettingsSlice> = [this.showGroupLabels, this.fontSize, this.color];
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

class DataLabelsCard extends FormattingSettingsCard {
    show = new formattingSettings.ToggleSwitch({ name: "show", displayName: "Show segment labels", displayNameKey: "ShowSegmentLabels", value: false });

    showTotals = new formattingSettings.ToggleSwitch({
        name: "showTotals",
        displayName: "Show bar totals", displayNameKey: "ShowTotals",
        value: false
    });

    fontSize = new formattingSettings.NumUpDown({ name: "fontSize", displayName: "Text size", displayNameKey: "TextSize", value: 9 });

    color = new formattingSettings.ColorPicker({ name: "color", displayName: "Segment label color", displayNameKey: "SegmentLabelColor", value: { value: "#FFFFFF" } });

    totalColor = new formattingSettings.ColorPicker({ name: "totalColor", displayName: "Total label color", displayNameKey: "TotalLabelColor", value: { value: "#252423" } });

    name: string = "dataLabels";
    displayName: string = "Data labels";
    displayNameKey: string = "Card_DataLabels";
    slices: Array<FormattingSettingsSlice> = [this.show, this.showTotals, this.fontSize, this.color, this.totalColor];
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
    layout = new LayoutCard();
    legend = new LegendCard();
    categoryAxis = new CategoryAxisCard();
    valueAxis = new ValueAxisCard();
    dataLabels = new DataLabelsCard();

    cards = [this.general, this.dataPoint, this.groupStyle, this.layout, this.legend, this.categoryAxis, this.valueAxis, this.dataLabels];
}

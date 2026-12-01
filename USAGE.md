# Quick start: Grouped & Stacked Bar Chart

How to add the visual to a Power BI report and set it up. For build steps, see [README.md](README.md).

## 1. Get the visual file

You need the packaged file `groupedStackedBarChart….pbiviz`.

- If someone sent it to you, skip to step 2.
- To build it yourself: run `npm install` and then `npm run package`. The file is written to the `dist/` folder.

## 2. Import it into your report

**Power BI Desktop**
1. Open your report.
2. In the **Visualizations** pane, click **…** and choose **Import a visual from a file**.
3. Select **Import** on the warning about custom visuals, then pick the `.pbiviz` file.
4. Select **OK** when the import finishes. A new icon appears at the bottom of the Visualizations pane.
   Click it to add the chart to the page.
5. Optional: right-click the icon and choose **Pin to visualization pane** to keep it for future reports.

If the import is blocked, or Power BI keeps showing an older version of the visual, turn on developer
mode and import again: **File → Options and settings → Options → Current file → Report settings**,
then tick **Turn on developer mode for this session** (labelled **Develop a visual** in some versions).
Not every version of Power BI Desktop shows this option, and most imports work without it.

**Power BI Service (browser)**
1. Turn on developer mode once: **Settings → Developer settings → Power BI Developer mode**.
2. Open the report in **Edit** mode.
3. In the **Visualizations** pane, click **…**, then **Import a visual from a file**, and pick the `.pbiviz` file.

The visual is saved with the report, so anyone who opens the report can see it without importing it.
To use it in another report, import it there too, or ask your Power BI admin to add it to the
organizational visuals.

## 3. Add your data

Drag fields into the four wells:

| Well | Put here | Example |
| ---- | -------- | ------- |
| **Axis** | The main category along the axis | Fiscal year |
| **Group (clustered)** | What should sit **side by side** | Scenario: Budget / Actual / Forecast |
| **Stack (legend)** | What should be **stacked** inside each bar | Region |
| **Values** | A number or measure | Revenue |

The example gives one cluster per year. Each cluster has three bars (Budget, Actual and Forecast), and each bar is split by region.

Only **Values** is required:
- Leave **Group** empty to get a normal stacked chart.
- Leave **Stack** empty to get a normal clustered chart.

### Drill down on the axis

Put a **hierarchy** (for example a date's Year › Quarter › Month) or **several fields** into **Axis**.
The visual then shows one level at a time, and the usual Power BI drill icons appear in the visual header:

- **Drill up** returns to the level above.
- **Drill mode** (the single down arrow): turn it on, then click a column or bar to drill into that item.
- **Go to the next level** shows the next level for everything.
- **Expand all down one level** keeps the parent: labels read like `2025 Qtr 1`.

Right-clicking a column or bar offers the same drill commands. Drill works on **Axis** only;
**Group** and **Stack** take a single field each. With many categories after drilling, try
**Spacing → Bar sizing → Fixed size (scroll)**.

## 4. Format it

Select the visual and open **Format visual** (the paintbrush icon).

| Card | What you can change |
| ---- | ------------------- |
| **Chart type** | Orientation (vertical columns or horizontal bars); Stacked or 100% stacked |
| **Series colors** | Colour for each stack value. The defaults follow the report theme. |
| **Scenario styles** | How each **Group** value (e.g. Budget / Actual / Forecast) is set apart: shades + patterns, shades only, patterns only, or off. Under each scenario you can set its **pattern** (solid, diagonal stripes, crosshatch, dots, horizontal lines, outline), the **pattern size** in pixels, and a **shade**: lighter or darker by a percentage (for example 30% darker or 10% lighter). A second legend row shows each scenario's style. |
| **Sort** | Order of **Axis** categories, **Group** values and **Stack** series, each set separately: *Data order* (the order from Power BI's own **Sort axis** menu on the visual), *Name A→Z / Z→A* (natural order, so Q2 comes before Q10; dates and numbers by value), *Total high→low / low→high* (sum of the measure), or *Custom*, where you type the names in order, separated by commas (e.g. `Budget, Actual, Forecast`). Names you leave out follow in data order. Stack order also sets the stacking order (first is at the bottom or left) and the legend order. Scenario styles and series colours stay with their item when it moves. |
| **Spacing** | **Bar sizing**: *Fit to visual* squeezes every axis category in; *Fixed size (scroll)* keeps each column width / bar height at the pixel size you set and scrolls (sideways for columns, up and down for bars) when they don't all fit. Also space between categories and bars, and corner radius |
| **Legend** | On or off; position top or bottom, aligned left, centre or right. **Title** and **Items** each have their own font, size, colour, bold, italic and underline |
| **Category axis** | On or off. **Category labels** and **Group labels** each have their own font, size, colour, bold, italic and underline; group labels can be turned off |
| **Value axis** | On or off, gridlines, display units (K / M / bn), decimal places, text |
| **Data labels** | **Segment labels** (shown only where they fit) and **Bar totals**, each with its own on/off switch, font, size, colour, bold, italic, underline and **alignment**. Segment labels align left, centre or right inside each segment. Totals align left, centre or right: above columns they line up with the column's edges; for horizontal bars, *Right* lines every total up in one column at the right. *Auto* keeps the standard placement. |
| **Segment label format / Bar total format** | Number format for each label type, like Power BI's *Format options*: **Format** (General uses the measure's own format from your model, e.g. $; also Whole number, Decimal number, Currency, Percentage, Scientific, or Custom with a format string such as `$#,0.0` or `0.0%`), **Percentage format**, **Thousands separator**, **Decimal places** (empty = Auto) and **Display units** (Auto / None / Thousands / Millions / Billions). Tooltips always use the measure's own format. |

## 5. Interact with it

- **Click** a segment to select it and filter the rest of the page. **Ctrl+click** adds to the selection.
- **Click a legend item** to select that whole series.
- **Click empty space** to clear the selection.
- **Hover** over a segment to see its tooltip: category, group, series, value and bar total.
- **Right-click** a segment for the usual Power BI menu (Drill through, Include or Exclude, and so on).

### Keyboard

Press **Tab** to move into the chart, or **Ctrl+→** in Power BI.

| Key | Action |
| --- | ------ |
| Arrow keys | Move between bars and up or down a stack |
| Home / End | Jump to the first or last bar |
| Enter / Space | Select the focused segment (hold Ctrl to add to the selection) |
| Esc | Clear the selection |

## Language

The visual follows the language set in Power BI. It is available in English and French; any other language falls back to English.

## Troubleshooting

| Problem | Fix |
| ------- | --- |
| The chart only shows a help message | Add a measure to **Values**. |
| Bars are too thin or labels are cut off with "…" | Set **Spacing → Bar sizing** to *Fixed size (scroll)*, make the visual larger, or turn on horizontal orientation. |
| Data labels are missing on some segments | Labels hide when they don't fit. Make the visual larger or the text smaller. |
| The legend is cut off with many series | The legend shows up to three rows. Move it to the bottom or make the visual wider. |
| Per-scenario styles reset after drilling or filtering | Fixed: per-scenario pattern, size and shade settings are saved by scenario name and survive drilling, filters and slicers in Desktop and the Service. Up to 12 scenarios can have their own settings; more use the automatic styles. The first time a new scenario appears while you edit, the report may show unsaved changes. |
| "Can't display this visual" in the Service | Your tenant may block custom visuals that aren't certified. Ask your Power BI admin. |

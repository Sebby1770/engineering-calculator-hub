# Facility rack inventory

Use **Facility capacity → Rack CSV** to take all rack schedules into a spreadsheet or bring new schedules back. The sheet includes the row cooling budgets and rack assignments. Keep a separate **Export plan** JSON file to retain the full facility configuration, module ratings, operating mode and pinned comparison.

## Try a 30 kW change

1. Start with the example under **N−1**. Choose **Pin baseline**, then **Rack CSV → Download template**. Alternatively, choose **Use current racks** to edit the same CSV in the browser.
2. In the **Row A** record for **R01**, change the final `upgraded` field from `1` to `0`. Keep all other records. Save as UTF-8 CSV or copy the header and the 24 data lines from the spreadsheet.
3. Use **Choose file** for a saved sheet, or paste into **Paste or edit cells** and choose **Preview inventory**. Compare the original 1,710 kW with the new 1,680 kW. The power margin moves from −10 to +20 kW. Expand **Row A** to see the edited rack and the new local limits.
4. **Edit sheet** takes you back to the input. **Close** or Escape discards the preview. **Apply inventory** replaces the row list and all rack schedules together. The pinned baseline stays intact. **Undo** restores the previous plan.

Review every row before applying. A missing row, missing rack or renamed ID removes the original entry. The preview requires acknowledgement for removals. Check the signed margins even when all fields parse successfully. The planner accepts designs that exceed limits so you can investigate alternatives with the [facility optimiser](FACILITY.md).

## Spreadsheet format

Use one record per rack. Repeat all nine row fields for each rack in the same row. Rows may be interleaved. The first occurrence of a row determines row order. The order of its rack records determines rack order.

| Column | Meaning |
| --- | --- |
| `row` | Row name, 1–80 characters |
| `water_branch` | Current facility water branch ID, for example `W1` |
| `air_zone` | Current facility air zone ID, for example `A1` |
| `row_water_kg_s` | Total water allocation for this row in kg/s |
| `row_air_kw` | Total air cooling available to this row in kW |
| `capture_min_pct` | Minimum liquid capture, 0–100% |
| `capture_max_pct` | Maximum liquid capture, at least the minimum and at most 100% |
| `cp_kj_kg_k` | Positive specific heat capacity in kJ/(kg·K) |
| `rise_k` | Positive coolant temperature rise in K |
| `rack_id` | Rack ID, 1–32 characters, unique within the row |
| `base_kw` | Base IT load in kW |
| `upgrade_kw` | Total IT load with the upgrade in kW |
| `water_kg_s` | Rack water allocation in kg/s |
| `air_kw` | Rack air cooling available in kW |
| `upgraded` | `0` for base load or `1` for upgraded load |

- Include each exact header once, in any order. Create any new water branch or air zone in the facility first. Assignments must match existing IDs.
- Use nonnegative decimal numbers with a decimal point where needed. Scientific notation is accepted. Omit unit text, thousands separators and percent signs. Round explicitly if the supplied decimal would change when stored by the planner.
- Use UTF-8 CSV or tab-separated cells up to 256 KB. Include 1–8 rows, each with 1–32 racks. A single trailing line break is optional. The preview identifies malformed data by physical line number.
- Quote labels containing commas or double quotes. Double each embedded quote. Line breaks, control characters and bidirectional control marks are invalid inside labels. Text columns with leading zeros should be imported into the spreadsheet as text.
- The template prefixes formula-like names with an apostrophe and doubles an existing leading apostrophe. The importer reverses that encoding. For example, a literal rack ID beginning with `'=` is written as `''=`. Only use spreadsheets from sources you trust.
- Each preview recomputes all [facility checks](PLANNERS.md) with the current plant. Changes to a spreadsheet cannot set the calculated verdict or remove a pinned baseline. This file has a different schema from the [single-row rack CSV](CAPACITY.md).

Run `node --no-warnings --test tests/facilityCsv.test.mjs` for the format and model tests. The browser suite includes a complete round-trip, failed imports, mobile layout, accessibility scans and undo.

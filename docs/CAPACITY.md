# Shared rack cooling and project handoff

The capacity planner checks one row of 1–32 racks with one shared water loop and one air zone. It runs locally, including on the static GitHub Pages build. Each rack has two possible loads and individual water and air limits. All racks operate at the same time. Changing a rack's selection changes both shared demands.

## Reproduce the example

Download [row-plan.json](demo/row-plan.json) and open **Planners → Rack capacity → Import**. Inspect the selection, then apply the import. The current case has five upgrades, and the three pins let you compare a smaller proposal and an increase in air cooling.

| Plan | Total rack load | Water reserve | Air reserve | Overall result |
| --- | ---: | ---: | ---: | --- |
| Three upgrades | 570 kW | +0.909 kg/s | +7.5 kW | Within limits |
| Four upgrades | 600 kW | +0.299 kg/s | 0 kW | At limit |
| Four upgrades with 155 kW of air | 600 kW | +0.299 kg/s | +5 kW | Within limits |
| Five upgrades with 150 kW of air | 630 kW | −0.311 kg/s | −7.5 kW | Over limit |

These are illustrative steady-state calculations. The model treats every kW of rack load as a kW of heat. It assumes fixed allocations, constant coolant properties and a common capture range. It does not model hydraulic distribution, pump curves, transients, failed equipment or site operating reserves. Confirm inputs and results independently before using them in an equipment decision.

## How a decision is calculated

The default eight racks each draw 60 kW or 90 kW. Each has a water limit of 1.9 kg/s and 24 kW of air cooling. The row has 12.5 kg/s and 150 kW. In the example, all eight racks meet their own local limits in either state.

For total load P, water capture fraction f, specific heat cₚ and temperature rise ΔT, the peak water flow is P × f_max / (cₚ × ΔT). Peak air demand is P × (1 − f_min). In the example f ranges from 0.75 to 0.85, cₚ is 4.18 kJ/(kg·K) and ΔT is 10 K. The two peaks come from different endpoints. Compare each to its own allocation separately.

The planner runs the existing rack engine for each selected load. It sums the peak heat duties and checks the shared water balance before dividing by cₚ × ΔT. This avoids a rounded sum of repeating flow values changing the verdict at a limit. Display rounding happens after the decision. A design needs positive reserve at every rack and both shared paths, even at a path with zero demand. Any deficit takes precedence over an exact limit. Invalid inputs suppress the decision.

**Upgrade forecast** keeps selected racks first in schedule order and then adds the others in schedule order. With different loads, this is one possible sequence. Its graph shows the shared budgets. The accompanying table includes local failures in the overall decision.

**Best fit** maximises the count of upgraded racks under the current assumptions. It first rules out states that fail local checks. Required upgrades and eligible upgrades that reduce or preserve load come first. For the remaining options it sorts by additional kW, preferring existing selections and then row order on ties. The cheapest k changes give the smallest total power for that count. Since both shared demands are nondecreasing in total power, a binary search can find the largest passing prefix. This argument depends on the single shared loop, zone and capture range. The action never changes a budget.

## Size shared cooling for the current rack selection

Open **Size cooling** below the shared limits. The default 10% headroom leaves at least one tenth of each installed budget unused at its own peak. Enter a percentage from 0 up to 100, excluding 100. The target applies to the shared water and air allocations. The planner preserves individual rack limits and reports any local issues that remain.

For a headroom fraction h, size each path to peak demand divided by (1 − h). The calculation compares unrounded products before selecting a rating. New water flow rounds up in 0.001 kg/s steps and new air capacity in 0.01 kW steps. At a 0% target an exact limit needs one extra step. A path with zero demand still requires positive allocation. Existing allocations that already satisfy the target are preserved, including finer ratings.

| Rack selection | Target headroom | Minimum water rating | Minimum air rating |
| --- | ---: | ---: | ---: |
| Three upgrades | 10% | 12.879 kg/s | 158.34 kW |
| Four upgrades | 0% | 12.201 kg/s | 150.01 kW |
| Five upgrades | 10% | 14.235 kg/s | 175 kW |

**Apply cooling budgets** increases deficient shared allocations in one edit. **Undo sizing** restores both previous values. Applied budgets travel with the row file. The sizing target remains a temporary preview setting. For a multi-row plan, use the [facility optimiser](FACILITY.md) to check the revised proposal against shared infrastructure.

## Pick the file that matches the task

| Action | What travels | What happens on import |
| --- | --- | --- |
| Capacity → Export plan | Current plan and up to three pinned alternatives, including IDs and assumptions. JSON, 128 KB maximum. | The model and engine versions must match. Results are computed again. Preview before replacing the planner state. Undo restores the previous state. |
| Capacity → Download CSV | One rack schedule, 32 KB maximum. | The schedule replaces current racks. Shared settings and pins stay in place. |
| Workspace → Export bundle | One project, up to 32 selected plan snapshots and up to 32 selected workbench revisions. JSON, 2 MB maximum. | Review inputs replay, then the project opens as a new local draft. Existing projects are preserved. |
| Workbench → Export review | One review and its two design cases. | Preview the reproduced results and import as a separate local copy. |

**Save to project** keeps the row and pinned layouts in this browser. Export a project bundle to transfer snapshots. The homepage link passes only the example's eight on/off flags. It does not share a custom plan. Use **Start facility with this row** to transfer the working layout to the [multi-row planner](PLANNERS.md).

CSV accepts the following exact header and unquoted comma-separated values. Use simple unique IDs up to 32 characters beginning with an ASCII letter or digit. Letters, digits, dots, hyphens and underscores are accepted after the first character. Loads and allocations must be finite and nonnegative. Use 0 for base and 1 for upgraded. Export JSON for other IDs.

```csv
rack_id,base_kw,upgrade_kw,water_kg_s,air_kw,upgraded
R01,60,90,1.9,24,1
R02,60,90,1.9,24,0
```

## Project integrity and recovery

In **Workspace → Design reviews**, select snapshots and revisions and check which parent links fall outside the file. Optional redaction removes workbench identifying text, decisions and parent links. The project, notes, history and numeric inputs remain visible. Share only with intended recipients.

The manifest records project and review IDs, parent IDs, byte counts, omitted review count and SHA-256 checksums. Bundles with snapshots also list plan IDs, kinds, sizes, checksums and the omitted plan count. Checksums detect unexpected changes. They cannot authenticate a reviewer. The importer verifies the file both at preview and before writing, remaps project references, and keeps the original evidence IDs. Existing workspace backups and cloud sync continue to exclude local workbench reviews and plan snapshots.

The importer stages the selected review collection and plan records and publishes them by saving the new project. If the workspace changed or the write fails, the importer attempts to remove the staged records. A browser interruption between writes can leave hidden, unreferenced data. Keep the downloaded file until you have reopened the project and checked its reviews on the receiving device.

## Automated checks

Run `npm test` for numerical cases, exhaustive small-layout comparisons, malformed files, interrupted imports and workspace recovery. Follow the [browser check instructions](DESIGN_REVIEW.md) for the server and static builds. The browser suite walks through a homepage selection, a local failure, a shared failure, a budget change, undo, print mode, a clean import and an altered bundle.

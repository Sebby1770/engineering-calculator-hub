# Design lab

[Open the lab](https://sebby1770.github.io/engineering-calculator-hub/lab/) to map two inputs against the limits of a design. Choose **Test ranges** in any planner or in a project report’s expanded plan details to start with your own inputs, including a selected comparison. **Open JSON** accepts an existing planner file or a saved study.

## A rover on a steep climb

A cable and its connectors sit between a 24 V pack and a converter. Four inspection rounds leave 44.29 Wh in the battery. The 320 W climb still pulls the converter below its 22 V input requirement.

1. Start with **Rover cable**. Select a square or move with the arrow keys. The 11 columns vary the resistance of the wire loop. The nine rows vary the load delivered during the climb. All 99 points replay four rounds with the original pack and other stages. **41 combinations fit**.
2. Select **Nearest fit**. Dropping from 120 to 100 mΩ keeps 320 W and leaves roughly 0.112 V above the minimum. Check the modelled current and energy margins next to the voltage.
3. Choose **Widest buffer**. The selected 60 mΩ and 240 W sit at the centre of a passing five-by-five square. A smaller climb load is a change to the mission. If 320 W is fixed, compare only that row.
4. Under **Check a reserve**, require more than 0.5 V on **Converter input** and select **Apply**. Now 28 samples pass. **Nearest fit** moves to 80 mΩ and 280 W. Open [the saved study](../public/examples/rover-reserve.json) to reproduce this selection.
5. **Open in planner** carries the selected inputs into a fresh copy, with the starting point pinned. **Save to project** stores that same comparison. The extra reserve belongs to the study. Keep the study file if the reviewer needs to verify the reserve.

Read the [battery model](BATTERY.md) before interpreting these results. Pack voltage, efficiency and resistance are fixed for each run. Real wiring and battery behaviour require independent assessment.

## More starting points

| Example | Starting axes | Passing samples | What to inspect |
| --- | --- | ---: | --- |
| [Sensor filter](https://sebby1770.github.io/engineering-calculator-hub/lab/?example=sensor) | Upper resistor × capacitance | 15 / 99 | Compare rail margin with settling time and bandwidth. |
| [Rack upgrades](https://sebby1770.github.io/engineering-calculator-hub/lab/?example=capacity) | Upgraded racks × shared air | 35 / 81 | At 150 kW of air the fourth upgrade hits its limit. More air alone cannot remove a water shortfall. |
| [Power outage](https://sebby1770.github.io/engineering-calculator-hub/lab/?example=facility) | Power per module × reserve | 20 / 99 | The reserve applies across all water and air groups as well as power. |

Use **Edit ranges** to change either variable, start, step or sample count. Each axis accepts 2–15 points. **Swap axes** changes which input the profile follows. A new scan resets the additional reserve. Planner inputs outside the active axes stay fixed. The rack count keeps existing upgrades first and fills in display order. The [facility optimiser](FACILITY.md) can search different layouts.

## Reading the evidence

- A tile passes only if every model check has positive margin and the chosen margin exceeds the extra reserve. Equality is at limit. A shortfall takes precedence. Incomplete points cannot be selected as passing designs.
- The displayed value belongs to the selected margin. A positive number on a failed tile means another constraint failed or the extra reserve was missed. The details give the separate model margins. Numbers are rounded for display.
- **Nearest fit** minimises squared distance from the original in grid steps. Ties favour less vertical movement, then the earliest sample in ascending row and column order. **Widest buffer** first maximises the radius of an axis-aligned square of passing samples centred on a point, then uses the same tie rules. The square cannot extend beyond the map.
- Changing the range or step changes these comparisons. A sampled region establishes no guarantee between points. Neither selection accounts for economics, production tolerance distributions, operating probability or feasibility outside the model.

## Handoff and storage

The lab runs locally. **Study JSON** records the source planner document including any pinned alternatives, selected starting case, ranges, extra reserve and current point. Reopening the file recomputes the grid. Treat it as editable input. The lab does not verify who made the study. Study files are limited to 600 KB. Individual planner files retain their [original size and version limits](PLANNERS.md).

**Results CSV** includes each sample’s two axis values, model verdict, verdict with the reserve, selected margin, square radius and issues. **Print** presents the map and current case. A [decision file](DECISIONS.md) can preserve notes and selected project cases for a reviewer.

Tab transfers use random references. Each copy is available for one hour in its originating tab, up to eight copies. Download a study or save the design before leaving. Review names, component values, infrastructure details and pinned alternatives before sending a file.

## Reproduce the software checks

With Node 24, run `node --no-warnings --test tests/designLab.test.mjs tests/labTransfer.test.mjs`. The suite includes all 512 binary three-by-three maps, decimal distance ties, invalid loads, strict boundaries, changed axes, file validation, cancellation, CSV quoting and storage failure. The Chromium workflow also transfers a sample from the homepage through a study into a planner, Workspace and a project report.

# From a planner to a project report

Choose Beam, Racks, Facility, Battery or Sensor on the homepage and use **Open planner** to keep the selected settings. **Lab** opens a [two-input study](DESIGN_LAB.md). Use **Test ranges** inside a planner or an expanded report to start from the current case. Each planner checks a separate design. Passing several checks independently does not establish that the designs will work together.

| Planner | Decision | JSON file limit | Pinned alternatives |
| --- | --- | ---: | ---: |
| [Beam planner](BEAM.md) | What solid rectangular depth clears both bending stress and deflection limits under combined loads? | 32 KB | 1 |
| [Rack capacity](CAPACITY.md) | Which racks fit, and how much shared cooling would meet a target reserve? | 128 KB | 3 |
| [Facility capacity](FACILITY.md) | How many upgrades fit across shared power, water and air systems during an outage? | 256 KB | 1 |
| [Battery mission](BATTERY.md) | How many cycles fit the pack, current and optional converter voltage limits? | 64 KB | 1 |
| [Sensor signal chain](SENSOR.md) | Will the loaded filter stay within the ADC rails, settle in time and pass the required band? | 32 KB | 1 |

## Review the rover field trial

Open the [rover report](https://sebby1770.github.io/engineering-calculator-hub/report/?example=rover) or use **Open bundle or decision** at `/report` with [rover-field-trial.json](../public/examples/rover-field-trial.json). Both open a read-only preview in the browser.

1. Choose **Needs attention**. Inspect **Rover supply cable**. Energy has 44.29 Wh of reserve, but the 320 W climb pulls the converter below 22 V. Switch to **Pinned 1** to reduce wire loop resistance from 120 to 106 mΩ. The converter has only about 9 mV to spare.
2. Inspect **Pressure transducer**. At a 6 V input the worst-case upper rail margin is −0.570 V. **Pinned 1** changes the top resistor from 10 to 18 kΩ and the capacitor from 1 to 0.82 nF. Check the new rail and settling margins together.
3. Use **Checks CSV** for every check in the selected plan and review cases, with units, record IDs and checksums. **Print / PDF** produces a summary with comparisons. The attention filter only changes the screen. Formula records appear separately with their replay status.
4. **Reset selections** restores the initial view. **Original bundle** downloads the source file. **Import as copy** creates a new draft with the original inputs and all included alternatives, regardless of which cases were selected.

Use **Decision record** to keep the selected cases and notes in a [replayable decision file](DECISIONS.md). For your own designs, use **Save to project** in any planner. Reopening a snapshot and saving again keeps both versions. Open **Workspace → Project report** to compare those records, switch between candidate and baseline reviews, or reopen a source plan. A local report link requires the project in the same browser. Share a bundle to move the data.

## Review the compute hall expansion

Open [Compute hall](https://sebby1770.github.io/engineering-calculator-hub/report/) and use **Import as copy**. The [same project file](../public/examples/compute-hall.json) works in **Workspace → Import bundle**.

1. **Open the redacted design review.** A 90 kW rack with 1.9 kg/s of water and 20 kW of air fits the nominal 80% capture assumption. At 75% capture the air demand is 22.5 kW. The next design gives each rack 24 kW of air.
2. **Open Row A under Saved plans.** Three upgraded racks and five base racks draw 570 kW. Load the pinned fourth upgrade. The air margin drops to zero even though each rack still fits. **Size cooling** with 10% headroom gives shared ratings of 12.879 kg/s and 158.34 kW for the original three upgrades. Apply the budgets or undo them as one edit.
3. **Open Compute hall.** The current design defers one upgrade. Swap designs to inspect the original proposal. All three rows have positive cooling margins. With one of three 850 kW feed modules offline, the power margin is 2 × 850 − 3 × 570 = −10 kW.
4. **Compare the remedies.** Choose **Apply module changes** to see the effect of adding one identical feed module. Undo, then choose **Defer one upgrade**. In the second case one rack returns to its base load and no equipment ratings change.
5. **Optimise layout** searches across rows for the largest feasible number of upgrades. Review the staged changes before applying. **Maximum** proves the count under the model assumptions. **Best found** reports a lower and upper bound when the search stops early. See the [optimiser guide](FACILITY.md).
6. **Open the inspection rover.** The paired battery runtime calculation compares continuous transit and climbing. The battery plan includes the full sequence of transit, scanning, climbing and radio transmission. Compare the four-round plan with the five-round alternative.

| Case | IT demand | Usable power | Power margin |
| --- | ---: | ---: | ---: |
| Normal, three modules | 1,710 kW | 2,550 kW | +840 kW |
| One module offline | 1,710 kW | 1,700 kW | −10 kW |
| Four installed, one offline | 1,710 kW | 2,550 kW | +840 kW |
| Defer one upgrade, one offline | 1,680 kW | 1,700 kW | +20 kW |

## Facility model

Use **Planners → Facility capacity** or choose **Start facility with this row** in the rack planner. A transfer uses temporary tab storage for the working row. The new facility starts with example plant settings. Save the row’s other comparisons before leaving.

A facility has 1–8 rows of up to 32 racks. Each row belongs to one water branch and one air zone. All rows share the power feed. Each active group has 1–64 identical modules. Unassigned groups have no effect until connected. Duplicate a row, assign its branch and zone, then edit rack loads or local limits. A row JSON import adds the working layout to the selected row’s groups and gives it a unique name.

- **Normal** uses every installed module. **N−1** checks the loss of one module for each group independently. The screen shows each group’s worst margin across these separate events.
- **Usable capacity** equals online count × module rating × (1 − reserve percentage / 100). Reserve applies to shared groups. Each rack and row retains its own limits.
- **Demand** uses simultaneous IT loads. Each water branch sums P × maximum capture / (specific heat × temperature rise) for its assigned rows. Air zones sum P × (1 − minimum capture). The water and air peaks occur at opposite endpoints. Decimal arithmetic and cross-multiplication preserve exact-limit checks for recurring flow rates.
- **Decision** requires a positive margin at each rack, row and active shared group. Zero means at limit. Invalid inputs suspend the overall decision.
- **Module changes** find the fewest additional identical modules per constrained group that restore positive shared margins. The calculation leaves row and rack allocations unchanged.
- **Deferring an upgrade** considers one selected rack at a time, in order of increasing kW reduction. It rejects changes that leave a shared group constrained and replays the whole facility before suggesting a passing option. Ties follow row and rack order. This search does not optimise a sequence of several deferrals.

This is a steady-state screening model. It excludes auxiliary electrical loads, pump curves, flow balancing, switching behaviour, dependencies between outages and transient response. Review measured loads and equipment limits independently.

## Saving and moving designs

Planner JSON includes the working inputs and any pins. Import checks the format and model version and recalculates results. A rack schedule CSV transfers only the rack list. The [battery guide](BATTERY.md) explains how older mission files open with a direct connection.

Use **Export bundle** in Workspace to move a project with up to 32 selected plans and 32 selected workbench reviews, within 2 MB. A bundle with plans uses v2. Exports without plans keep v1 compatibility. Preview checksums and replay before import. Checksums detect changes and cannot establish who produced a file. Review every included name, note, input and plan before sharing.

Local snapshots and workbench reviews are excluded from ordinary workspace backups and cloud sync. Keep a project bundle before clearing site data or moving browsers. If a snapshot fails validation, Workspace offers the original record for recovery.

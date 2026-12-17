# A compute hall expansion, from a rack to a project

Open **Workspace → Preview example project → Import as copy**. The [same project file](../public/examples/compute-hall.json) works in **Import bundle**. The example creates a new local draft and leaves existing projects in place.

## Walk through the decision

1. **Open the redacted design review.** A 90 kW rack with 1.9 kg/s of water and 20 kW of air fits the nominal 80% capture assumption. At 75% capture the air demand is 22.5 kW. The next design gives each rack 24 kW of air.
2. **Open Row A under Saved plans.** Three upgraded racks and five base racks draw 570 kW. Load the pinned fourth upgrade. The air margin drops to zero even though each rack still fits. The [row planner guide](CAPACITY.md) covers inputs, CSV and best fit.
3. **Open Compute hall.** The current design defers one upgrade. Swap designs to inspect the original proposal. All three rows have positive cooling margins. With one of three 850 kW feed modules offline, the power margin is 2 × 850 − 3 × 570 = −10 kW.
4. **Compare the remedies.** Choose **Apply module changes** to see the effect of adding one identical feed module. Undo, then choose **Defer one upgrade**. In the second case one rack returns to its base load and no equipment ratings change.
5. **Open the inspection rover.** The paired battery runtime calculation compares continuous transit and climbing. The battery plan includes the full sequence of transit, scanning, climbing and radio transmission. Compare the four-round plan with the five-round alternative.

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

## Battery mission model

Enter 1–12 consecutive load stages. Each stage uses a constant delivered load in watts for a specified number of minutes. Use the sum of simultaneous device loads for that stage. A cycle runs the stages in order. The planner supports up to one million cycles.

| Quantity | Calculation |
| --- | --- |
| Usable pack energy in Wh | Nominal voltage × rated Ah × usable fraction |
| Requested pack energy in Wh | Cycles × sum of stage watts × minutes / (60 × converter efficiency) |
| Peak pack current in A | Largest stage load / (nominal voltage × converter efficiency) |
| Positive reserve | Usable energy exceeds demand and peak current stays below the limit |

In the 24 V, 20 Ah rover, 85% usable capacity gives 408 Wh. Four 30-minute cycles draw about 342.03 Wh from the pack at 92% converter efficiency. The 320 W climb requires about 14.49 A. A fifth cycle exceeds available energy. Lowering the current limit to 14 A also rules out a single cycle. The maximum cycle count respects both constraints and excludes exact exhaustion.

The discharge trace uses nominal voltage and fixed efficiency. Endurance estimates assume the sequence repeats. Real packs have voltage sag, temperature effects, ageing and protection behaviour. Check starting currents and manufacturer data independently.

## Saving and moving designs

**Save to project** creates a local snapshot. Opening a copy and saving again keeps both versions. A facility JSON file includes the working case and one optional baseline (256 KB total). A battery file holds one mission and an optional comparison (64 KB total). Import checks the input format and model version, then recalculates the results. Print creates a readable report.

Use **Export bundle** in Workspace to move a project with up to 32 selected plans and 32 selected workbench reviews, within 2 MB. A bundle with plans uses v2. Exports without plans keep v1 compatibility. Preview checksums and replay before import. Checksums detect changes and cannot establish who produced a file. Review every included name, note, input and plan before sharing.

Local snapshots and workbench reviews are excluded from ordinary workspace backups and cloud sync. Keep a project bundle before clearing site data or moving browsers. If a snapshot fails validation, Workspace offers the original record for recovery.

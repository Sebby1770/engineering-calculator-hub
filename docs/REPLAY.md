# Reproduce the reference checks

Open [Verification](https://sebby1770.github.io/engineering-calculator-hub/verification/) and choose **Run checks**. The browser loads the evaluators on demand and runs the built-in examples. They use no Workspace inputs.

**Inspect measurements** lists the raw outputs alongside the fixed values, units and tolerances. Use **Expected shortfalls** to examine designs intended to fail a constraint. For example, the long cable leaves about 44.29 Wh in reserve yet misses the converter minimum by about 0.238 V. Correctly reproducing both margins and the over-limit status counts as a match. **Mismatches** shows discrepancies between the calculation and its reference.

**Download results (JSON)** includes all cases, even when filtered. The file records the UTC run time, inputs, version pairs, expected and measured outputs, relative tolerances and match flags. The separate evidence inventory covers the full calculator library and its gaps.

## What gets checked

The current set includes 122 formula cases for 36 of the 68 calculators. Each case goes through the same `verifyFormula` routine used for the published inventory. This checks the version, active inputs, output identifiers, units and values. The 32 remaining calculators have no passing fixed reference set in this inventory.

A complete run has **135 matches** across 122 formula cases and 13 planner cases. Six planner designs have positive margins, one reaches a limit exactly and six exceed a limit. All thirteen count towards the total only when their outcomes and checked numbers agree.

The thirteen planner examples exercise five models with independently specified expected values. Each compares the planner version, the design outcome and selected unrounded margins using a relative tolerance of 10⁻¹⁰. For both formulas and planners a numeric result agrees when the absolute difference is at most the relative tolerance times the absolute expected value. Zero and text must match exactly.

| Planner | Cases | Reference calculation |
| --- | --- | --- |
| [Beam planner](BEAM.md) | Centre load, uniform load, tip load | Compare reaction, peak moment, bending stress, deflection and remaining deflection allowance. For the three cases the expected deflections are 40/3, 25/3 and 125/24 mm. |
| Rack capacity | 3, 4 and 5 upgrades | Total load is 480 + 30n kW. Air has 150 − 0.25 × load kW left. Water has 12.5 − 0.85 × load / 41.8 kg/s left. Four upgrades reach the air limit exactly. |
| Facility capacity | All online and one module offline | Three rows draw 1,710 kW. Each online module supplies 850 kW. The power margin changes from +840 to −10 kW. |
| Battery mission | 4 and 5 ordinary rounds, 4 with a long cable | Start with 408 Wh. Divide device energy by 0.92 for direct operation. With 0.14 Ω in series, take the higher converter voltage solving V(24 − V) = 0.14 × load / 0.92 for each stage. Compare peak-load voltage with 22 V and subtract pack energy from 408 Wh. |
| Sensor signal chain | 4.5 and 6 V peaks | Include the 1 kΩ source, 1 MΩ ADC load and opposing ±1% excursions on the 10 kΩ and 20 kΩ resistors. Take the smaller distance to ground or the 3.3 V reference at the relevant gain extremes. |

These are regression checks on a limited set of inputs. They do not establish general model validity, hardware safety or independent engineering review. See the [fixed formula cases](../src/data/formulaFixtures.ts), [electrical cases](../src/data/electricalFixtures.ts) and [planner references](../src/lib/replayChecks.ts).

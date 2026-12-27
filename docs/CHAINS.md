# Calculator chains

Open `/chains` to join 1–12 steps from the 36 shared formula calculators. Choose **New chain** for a blank start or try one of the examples.

| Route | What to try |
| --- | --- |
| `/chains?example=pump` | Double rainfall intensity from 50 to 100 mm/h. The linked runoff doubles the pump load and halves estimated battery runtime from about 5.64 to 2.82 hours. |
| `/chains?example=drive` | Change the first gear ratio. Torque and speed feed the second pair, whose torque drives the shaft stress and twist calculation. |
| `/chains?example=signal` | Change divider targets and inspect the RC cutoff and ADC code. The two branches use the unloaded output resistance and nominal DC voltage independently. |

The pump example assumes steady operation at peak flow with the entered total head. Battery conversion efficiency covers motor and drive losses. The gear example assumes constant mesh efficiency. The ADC example uses an ideal high-impedance input. Check the model notes for each step before using results.

## Start from a calculator

Choose **Start a chain** in any of the 36 supported calculators. Your current inputs become the first step. The chain opens in the same tab using a temporary reference. Its first step is recalculated from those inputs. Confirmations, project notes and baselines stay with the original calculator. On returning to an individual calculator from a chain, the calculator URL contains the resolved input values.

## Build and inspect

1. Add a calculator. The picker lists tools with compatible inputs in their default mode first.
2. Choose an earlier result from an input’s source menu. Only numeric results with a matching quantity kind and explicit compatible units appear. Some tools expose more inputs after a mode change.
3. Change a manual value to recalculate. A failing step pauses its dependants. Independent branches continue to run. Inspect **Show working** for calculation steps or **Open calculator** for the populated standalone tool.
4. Choose **Manual input** to disconnect a link and keep its current full-precision value. An unavailable link leaves an empty field. Disconnect all outgoing links before removing a step. Changing a mode removes inactive fields. Undo and redo retain up to 50 edits for this session.
5. Use **Sensitivity study** to sample a nonzero manual input at 21 evenly spaced factors from 80% to 120%. Choose a numeric result on the same step or a downstream branch. Drag the point or use arrow keys to inspect samples. A gap means the chain could not calculate that sample. Applying a sample updates the input and reruns the chain. Review model warnings and limits separately. The sampled curve cannot establish a safe range or a continuous optimum.

## Links and units

Links pass unrounded numeric values in the source output unit. The conversion table in [chain.ts](../src/lib/chain.ts) covers supported changes of scale for current, voltage, resistance, power, frequency, stress, pressure, length and area. Temperature differences in K and °C have equal scale. Converting an absolute temperature from K to °C also applies the offset. Unitless values, selector codes and text outputs stay unlinked. Equal units alone cannot connect bending moment to torque.

The author decides whether a result makes physical sense as a particular input. For example, choose shaft power for a pump driven through a motor with a separate electrical efficiency. A link to hydraulic power would omit pump losses.

## Save and replay

**Save locally** keeps one explicit copy in browser storage under `engineering.hub.chain.v1`. Restore previews that copy and recalculates it. Saving again asks before overwriting. **Print** includes each step’s inputs, link sources, results and model notes. Save or export before leaving the page.

**Export JSON** writes `hub.chain` version 1 with calculator slugs, equation and rule versions, and active inputs. Manual inputs are decimal strings. A link such as `{"step":2,"output":"shaftPower"}` uses a one-based earlier step and the output’s stable ID. The file excludes calculated results and sensitivity samples. **Import** accepts up to 32 KiB, rejects unknown fields and versions, validates every link and checks the whole chain before preview. No expressions execute.

The optional `/chains?start=…` handoff reads a single calculator copy in the same browser tab. Export JSON to transfer a chain between devices.

## Checks

- `node --no-warnings --test tests/chains.test.mjs` covers all default calculators, query replay, examples, unit matching, blocked paths, file validation and sensitivity.
- [The browser flow](../scripts/browser/chains-flow.mjs) exercises editing, local storage, JSON round trips, printing, keyboard controls, responsive layout and accessibility in light and dark themes.

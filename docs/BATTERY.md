# Battery missions and the DC supply path

Open **Planners → Battery mission**. Start with **Survey rover** and pin the current mission. Choose **Long cable**. Both examples use the same 24 V, 20 Ah pack, 85% usable capacity, 18 A current limit and 92% converter efficiency.

| Four rounds of the same mission | Direct connection | Long cable |
| --- | ---: | ---: |
| Energy delivered to devices | 314.67 Wh | 314.67 Wh |
| Converter loss | 27.36 Wh | 27.36 Wh |
| Wire, connector and board loss | 0 Wh | 21.68 Wh |
| Total pack demand | 342.03 Wh | 363.71 Wh |
| Energy reserve | 65.97 Wh | 44.29 Wh |
| Peak pack current | 14.49 A | 15.98 A |
| Lowest converter input | 24 V | 21.76 V |

The climb asks for 320 W. The long cable leaves enough battery energy for the four rounds, but the converter needs at least 22 V. The calculated input is 0.24 V short. Reducing the number of rounds cannot clear a constraint within a single stage.

Choose **Test 106 mΩ wire**. The planner keeps 15 mΩ of connector resistance and 5 mΩ of PCB resistance. Changing the wire loop from 120 to 106 mΩ raises the converter input to about 22.009 V at the peak. This is a mathematical threshold with very little headroom. Choose a suitable operating margin independently.

## Inputs and results

- Enter the power delivered to the devices in each stage. Stages run in order and repeat for the chosen number of cycles. Sum simultaneous device loads before entering a stage.
- **Include path losses** models the total series resistance of the positive and return conductors, contacts and PCB traces upstream of the converter. Enter each segment once, in milliohms. A minimum converter input of zero disables that voltage threshold.
- **Power by stage** shows the pack draw, distribution loss, converter loss and delivered power. Inspect a different stage to see the converter voltage. The discharge chart cursor also reports converter input voltage.
- **Cycle capacity** requires positive margins at every stage. A schedule that exactly exhausts the usable energy, reaches the current ceiling, touches the input floor or reaches maximum transfer power is at its limit. Any deficit takes precedence.
- **Wire budget** finds the largest whole milliohm value for the wire loop that passes all checks. The search covers 0 through 1,000,000 mΩ. Resistance increases source current and losses on the modelled branch, so the planner can search by repeatedly halving the interval. Each trial reruns the full schedule. If zero wire resistance already fails, the planner reports that wire changes alone cannot fix the design.

## Model

Let V be nominal pack voltage, R the sum of the series resistances in ohms, η the converter efficiency as a fraction, P the device load in watts, and I the pack current in amperes.

The converter sees V − IR. At a constant device load, P = η I (V − IR). The planner uses the high-voltage, low-current solution of this quadratic. The direct connection has I = P / (η V). Positive resistance limits deliverable device power to η V² / (4R). Beyond this value the planner identifies the first unreachable stage and suppresses the energy and current results. Valid input files can still be saved and reopened for correction.

The equations separate the power terms at every stage.

| Term | Power |
| --- | --- |
| Device load | P |
| Converter loss | P / η − P |
| Path loss | I²R |
| Pack draw | V I = P / η + I²R |

Multiplying each term by hours and summing over all stages and repeats gives the energy budget in Wh. Every segment carries the same current, so its contribution to path loss is proportional to its resistance. The energy trace assumes the requested profile can run. When a current or voltage threshold fails, the energy estimate describes the request only.

This is a steady-state screening model. Voltage, resistance and efficiency are constant. The model omits temperature rise, electrochemical sag, switching dynamics, startup current, protection trips and component ratings. Do not use the wire budget to select a cable without checking physical ratings and operating conditions.

## Files and reproducibility

Direct-only missions with direct-only comparisons retain file version 1.0.0. A mission or pinned comparison with a supply path uses version 1.1.0. Both versions are accepted. A file stores the inputs only. Reopening a saved snapshot or importing a project recalculates the results. JSON files are limited to 64,000 bytes.

Run `node --test tests/batteryMission.test.mjs tests/batterySupply.test.mjs` with Node 24. Tests include a 4 A reference circuit, exact boundaries, impossible loads, full wire-budget sweeps and legacy project replay. The browser workflow exercises the long-cable example, stage controls, sizing, printing and reopening a saved comparison.

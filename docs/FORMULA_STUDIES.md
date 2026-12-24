# Parameter studies

Open any of the 36 shared engineering formula calculators and choose **Explore a range**. This calculates the current design and varies one input while holding the other values and formula mode fixed. Choose any available numeric output. The graph, sample table and CSV all use the same evaluated points.

## How much load can the example battery support for eight hours?

1. Open the [battery runtime study](https://sebby1770.github.io/engineering-calculator-hub/battery-runtime-calculator/?study=1). The starting inputs give 921.6 Wh of usable output energy and 9.216 h at 100 W.
2. Keep **Average load** and **Estimated runtime** selected. The study checks 21 loads from 50 to 150 W.
3. Choose **At least** and enter **8** hours. Fourteen samples meet the goal. **Closest within goal** selects 115 W for about 8.014 h. Press the right arrow on the plot to inspect 120 W and see the runtime fall to 7.68 h.
4. Select 115 W again, then choose **Compare with current**. The calculator keeps 100 W as the baseline and reruns the candidate at 115 W. Add a rationale and choose **Save both runs** to preserve the comparison.

The exact equality for this simple model is 921.6 Wh ÷ 8 h = 115.2 W. The study selects a calculated sample. It only finds 115.2 W if that value is on the chosen grid. The standard battery model assumes constant efficiency and usable capacity. Check the separate mission planner for varying loads and wiring losses.

## Reading and reusing a study

- **Inspect** a point by tapping or dragging across the graph. With the graph focused, arrow keys move one sample, Page Up and Page Down move five, and Home and End select the endpoints. **All samples** shows full numeric results, warnings and errors.
- **Minimum** and **Maximum** jump to the smallest and largest valid outputs. **Closest within goal** finds the nearest qualifying output to the requested ceiling or floor, including equality. Ties select the first matching sample. These comparisons use the evaluator’s full numeric values. The graph rounds display values. Changes between percentages are in percentage points (pp).
- A dotted vertical marker locates the original input if it falls in range. The solid marker locates the selected sample. A horizontal dashed line shows the goal when it falls within the displayed output range. Orange dots miss the goal. A cross marks a calculation with no valid numeric output. Select it to read the explanation.
- **Use sample** updates the calculator and recalculates its outputs, retaining any existing comparison baseline. Sampling alone leaves the calculator inputs unchanged. Existing project records remain untouched. Editing the main inputs closes the study.
- **Study CSV** downloads the sampled values, equation and rule versions, fixed inputs, units, goal, warnings and errors. The study settings are temporary. Print while the study is open to include its graph. To link directly to the default study for a calculator, append `?study=1` to its URL.

## Limits and checks

The grid includes both endpoints. Choose 11, 21, 41 or 81 points. For whole-number inputs such as ADC resolution, the grid uses distinct integers and may return fewer points than requested. Categorical modes, hidden inputs, network size and solved values are held fixed. Numeric outputs must match the original quantity and unit.

Only sampled points are evaluated. Missing samples and discontinuities can occur between valid points. For example, open the [power study](https://sebby1770.github.io/engineering-calculator-hub/power-calculator/?study=1&mode=2&voltage=12&resistance=2), vary resistance from −2 to 2 Ω and inspect the invalid division at zero. A goal only tests one output. Other design limits and warnings still apply.

Run `node --no-warnings --test tests/formulaStudy.test.mjs` with Node 24 to check the shared calculations, sampling, goal logic and export. The browser suite covers comparison, keyboard access, mobile layout, printing and invalid samples.

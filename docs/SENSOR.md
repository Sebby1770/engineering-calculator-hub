# Sensor signal-chain planner

Open **Planners → Sensor signal chain**. The example connects a resistive voltage source to a loaded divider, shunt capacitor and ideal analogue-to-digital converter (ADC). The interactive circuit, step response and frequency plot use nominal components. The margin checks include the specified component tolerances.

## Reproduce the example

1. **Pressure sensor** uses 0.5–4.5 V, 1 kΩ source resistance, a 10 kΩ / 20 kΩ divider, 1 nF to ground, and a 1 MΩ ADC input. The 12-bit converter has a 3.3 V reference. With ±1% divider resistors and ±10% capacitor, the nominal pin spans 0.320–2.883 V. It covers about 77.65% of the converter range. The longest settling time is about 68.52 µs within 80 µs available.
2. **Clipped input** raises the source maximum to 6 V. The worst upper rail margin drops to −0.570 V. Pin that design. Apply the suggested 18 kΩ upper resistor and 0.82 nF shunt capacitor. Compare the resulting margins and input step size. These suggestions use the same source, lower resistor, load, converter and tolerance assumptions.
3. **Slow filter** uses 12 nF. Check the bandwidth and acquisition deficits. Inspect the nominal response using arrow keys on the graph, or tap the plot. The step plot spans ten time constants. The frequency plot runs from 0.01 to 100 times the nominal cutoff on a logarithmic axis.

**Save to project** keeps a local snapshot. **Export JSON** stores inputs and the optional pinned baseline. Import validates the format and model version and recalculates every result. Files are limited to 32 KB. The printout includes component values, the current limits and the pinned comparison, if present.

## Calculation

Let X = Rs + R1 and Y = R2 ∥ Rin. The converter input resistance Rin and the lower resistor R2 both connect from the input node to ground. Resistances use kΩ and capacitance uses nF, so (X ∥ Y) × C directly gives the time constant τ in µs.

| Quantity | Model |
| --- | --- |
| Loaded DC gain | g = Y / (X + Y) |
| Nominal converter voltage | Vin × g |
| Low-pass cutoff in Hz | 10⁶ / (2π × τ) |
| Least significant bit (LSB) in V | Reference / 2ᴺ for N converter bits |
| Ideal digital code | Floor of pin voltage / LSB, clamped to 0 through 2ᴺ − 1 |
| Input-referred step | LSB / g |
| Settling time to half an LSB | τ × max(0, ln(2 × input span × g / LSB)) |

The sensor steps across its entire voltage range from a settled starting point. The available acquisition interval starts with this step. The first-order residual decays exponentially. See [Analog Devices on first-order settling and the half-LSB criterion](https://www.analog.com/en/resources/analog-dialogue/articles/what-are-the-important-timing-factors-for-low-power-precision-signal-chain-apps-part-1.html).

### Tolerances and decisions

The two divider resistors vary independently within the specified percentage. Source and ADC load resistances remain fixed. The shunt capacitor has its own tolerance.

- The rail test uses both extremes of loaded gain, allowing for negative source voltages. The smaller distance to ground or reference is the margin. An input at exactly zero is at the lower limit.
- The visibility test requires the smallest scaled voltage span to exceed one LSB. This is a minimal resolution check. It does not establish measurement accuracy.
- Minimum cutoff occurs at maximum X, Y and C. This checks whether the filter passes the required band up to its half-power point.
- The longest settling time increases with Y and C. For these maximum values and K = 2 × input span / LSB, vary X. The settling function is proportional to (1 − g) ln(Kg) where positive. Its interior maximum satisfies X/Y = ln(K / (1 + X/Y)). A monotone binary search over the allowed X range includes this possible peak between tolerance endpoints.

For each check a positive margin passes. Zero is at limit and any negative margin takes priority. Rail and span checks use decimal arithmetic before rounding. The timing and bandwidth checks treat differences within 32 machine epsilons of their larger operand as an exact limit.

The component search first tries the current upper resistor, then E12 values in order of smallest multiplicative change. For each, it retains the capacitance if possible, or tests the largest lower E12 value below both dynamic limits. Every suggestion is evaluated again before display. The search covers 0.001 to 1,000,000 in the displayed units and assumes unchanged tolerances. Confirm availability, voltage and power ratings separately.

## Scope

This is a linear, single-pole screening model. The ADC has a fixed resistive input, an ideal reference and unipolar code bins. The model excludes switch resistance, sample-and-hold charge sharing, leakage, multiplexer kickback, alias rejection, component drift, offset, noise and ADC linearity. Check these against device specifications and bench results before choosing hardware.

Run `node --test tests/sensorPlan.test.mjs` for the reference vectors, tolerance sweeps, exact boundary checks, suggestion replay and file validation. The repository browser suite includes a mobile save, re-open and comparison.

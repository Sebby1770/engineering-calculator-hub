# Beam planner

Open **Planners → Beam planner** to inspect a straight, solid rectangular beam under static downward loads. The planner checks the peak elastic bending stress and vertical deflection against limits you supply. A pass only covers those two checks.

## Try a design change

1. Select **Centre load**. A 4 m simply supported beam carries 10 kN at midspan. Its 60 mm wide, 100 mm deep section has elastic modulus 200 GPa. Both reactions are 5 kN. The 10 kN·m peak moment gives 100 MPa bending stress, below the 150 MPa allowance. Deflection reaches 13.333 mm, exceeding the L/360 limit by 2.222 mm.
2. Select **Pin baseline**, then **Apply 107 mm**. Stress falls to 87.344 MPa and deflection to 10.884 mm. The new depth leaves about 0.227 mm of deflection margin. The forces and moments stay the same because the supports are statically determinate and the applied loads are unchanged.
3. Drag the point load or move it with the arrow keys. Select a peak above a plot to inspect that station. Away from midspan, the largest moment and deflection can occur at different positions. Matching span and support type lets you overlay the pinned curves.

Two other examples illustrate how to read the plots.

| Example | What to inspect |
| --- | --- |
| Partial load | The 5 m rail carries 6 kN at 1 m, 3 kN at 4 m and 2.5 kN/m from 1.5 to 4.5 m. The peak moment of 10.752 kN·m occurs where shear crosses zero at 2.460 m. Peak deflection is 5.318 mm at about 2.490 m. |
| Cantilever | The 2 m arm carries 3 kN at the tip plus 1 kN/m over the span. The fixed support supplies 5 kN and an 8 kN·m counterclockwise couple. The internal moment at the root is −8 kN·m. The free end drops 7.513 mm. |

## Model and units

The model assumes linear elastic Euler–Bernoulli bending with small displacements, small rotations, constant elastic modulus E and constant second moment of area I. Simple supports are a pin at the left and roller at the right. A cantilever is fixed at the left and free at the right. Position x runs from 0 to the span L, measured in metres from the left.

| Input | Accepted range |
| --- | --- |
| Span L | 0.05–100 m |
| Width w and vertical depth h | 1–5,000 mm each, including fractional millimetres |
| Elastic modulus E | 0.001–1,000 GPa |
| Allowable bending stress | 0.001–10,000 MPa |
| Divisor n in the deflection limit L/n | 1–10,000 |
| Point loads | Up to 12, each 0–1,000,000 kN anywhere on the span |
| Uniform distributed loads | Up to 8, each 0–1,000,000 kN/m over a positive length within the span |

At least one load must be positive. Coincident forces add, and distributed loads may overlap. A force applied directly at a support contributes to its reaction without bending the beam. Changing the span scales all positions with it. A distributed load retains its intensity, so its total force changes with its loaded length.

Positive reactions act upward. Positive internal moment M is sagging, shear V = dM/dx, and positive deflection y is downward. Slope is dy/dx in radians. Peaks retain the sign of the largest absolute value. The curve on the beam sketch exaggerates displacement.

For a point force P a distance a from the left, let b = L − a. Simple support reactions are Pb/L and Pa/L. The cantilever reactions are P and Pa at the fixed end. For reaction calculations, a uniform load q over length ℓ contributes qℓ at the centre of that interval.

For width and depth in mm, I = wh³/12 in mm⁴. Flexural rigidity in kN·m² is E[GPa] × I[mm⁴] × 10⁻⁶. The following expressions give displacement in metres for P in kN and lengths in metres.

| Support | x ≤ a | x ≥ a |
| --- | --- | --- |
| Simply supported | Pb x(L² − b² − x²)/(6LEI) | Pa z(L² − a² − z²)/(6LEI), with z = L − x |
| Cantilever | P x²(3a − x)/(6EI) | P a²(3x − a)/(6EI) |

The solver adds the responses at each common station, following [MIT’s Beam Displacements, Figure 6 and Example 5](https://ocw.mit.edu/courses/3-11-mechanics-of-materials-fall-1999/13534abb67b86d2fb8ee11a1f4f2b8c4_MIT3_11F99_bdisp.pdf#page=9). It splits each distributed load at x. On each side, the point-force response is a polynomial of degree at most three in the load position a. Two-point Gauss–Legendre integration is therefore exact up to floating-point roundoff. See [NIST DLMF, Gauss quadrature](https://dlmf.nist.gov/3.5#v).

## Peaks and checks

Each load boundary and both sides of every interior point-force jump are candidates. Between boundaries the shear is linear, so its zero gives an additional moment candidate. For downward loads on simple supports, slope decreases monotonically. Bisection locates its zero for peak deflection. Cantilever deflection peaks at the free end. The plot samples supplement these calculations and do not control the verdict.

Peak bending stress in MPa is 10⁶ × |M| × h/(2I) for the peak moment in kN·m. This uses the outer-fibre stress relation in the [Air Force Stress Analysis Manual, §1.3.1.1](https://engineeringlibrary.org/reference/simple-beam-bending-air-force-stress-manual). The deflection limit is 1,000L/n in mm.

Each margin equals the allowance minus demand. A negative margin fails. Both margins must be positive to pass. Otherwise the result is at limit. A difference within 64 machine epsilons times the larger magnitude counts as zero to handle floating-point roundoff.

With fixed width, material and loads, stress varies as 1/h² and deflection as 1/h³. The planner estimates the limiting depth from each relation and reruns the model to find the smallest whole depth from 1 to 5,000 mm with two positive margins. Check section availability and update any weight-dependent loads when changing depth.

## Scope and verification

**Self-weight must be entered explicitly.** The two checks omit shear deformation and failure, lateral instability, vibration, creep, local bearing, connections and code load combinations. Short or deep members and designs with large predicted rotations or displacements can violate the model assumptions. The input bounds describe the calculator’s range. Verify material properties, load cases, limits, stability and support details independently before using results for design.

**Export JSON** writes only the inputs and optional pinned comparison under schema `beam-plan` version `1.0.0`. Import checks both designs, rejects unknown fields and versions, and recalculates the results. Files are limited to 32,000 bytes. **Station CSV** exports x in m, shear in kN, moment in kN·m, displacement in mm and slope in radians. Duplicate positions at interior point forces give the left value first, then the right. The two endpoints use the internal values.

Run `node --test tests/beamPlan.test.mjs` with Node 24. Reference cases include PL³/(48EI) for a centre force and 5qL⁴/(384EI) for a full uniform load on simple supports. Cantilever tip cases use PL³/(3EI) and qL⁴/(8EI). A separate integration of the piecewise bending moment checks overlapping loads at more than 300 stations for each support type.

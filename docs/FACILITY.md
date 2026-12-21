# Optimising facility upgrades

Start with **Planners → Facility capacity**. In the standard three-row example, the nine selected upgrades draw 1,710 kW. One offline feed module reduces usable power to 1,700 kW.

1. Choose **Pin baseline** to keep the starting proposal.
2. Select **Keep current upgrades** and choose **Optimise layout**. The search explains why all nine upgrades cannot stay within the power limit.
3. Clear the checkbox and optimise again. Eight upgrades fit. The example draws 1,680 kW with 20 kW of power headroom.
4. Use the slider or arrow keys to stage seven upgrades. Demand drops to 1,650 kW. The row strips identify exactly which racks change. Each shared group has a before and after margin.
5. **Apply layout** commits the preview as one edit. **Undo layout** restores your previous selections. Save the plan or export JSON to preserve an applied layout and its pinned comparison.

The [screening assumptions](PLANNERS.md) apply at every step. **Defer one upgrade** still searches for the smallest single power reduction that repairs the current plan. **Optimise layout** can move several upgrades between rows while holding all module ratings, rack allocations and group memberships fixed.

## What the search guarantees

The objective is the largest number of upgraded racks with positive margins on every active path. The count treats every rack as one upgrade. It does not estimate throughput, cost or resilience to simultaneous failures. Check actual demand and local engineering limits before making equipment decisions.

For each rack, the optimiser checks both operating states. It keeps any mandatory upgrades and any eligible upgrade that reduces or preserves demand. These count towards the fixed minimum on the slider. If **Keep current upgrades** is selected, previously upgraded racks are also fixed. A failed lowest-load assignment prevents a feasible layout under that policy.

Within each row, each kW of added IT load has the same water and air multipliers. For a given count the smallest power increments therefore minimise every affected demand. The search uses those sorted prefixes and drops counts that reach a row limit. Equal increments favour current selections, then schedule order.

The search checks shared power, each branch and each air zone using the same cross-multiplied decimal balances as the facility engine. Each resource family alone gives a ceiling by fitting its cheapest increments independently. Taking the smallest of these ceilings keeps a valid upper bound even where branch and zone assignments cross.

A passing initial layout and a greedy schedule provide lower bounds. If these cannot establish the maximum, the search considers up to 25,000 branches, skipping combinations that cannot beat the best count or would reach a limit. **Maximum** means the search exhausted all improving options or reached its upper bound. **Best found** means a larger count could still exist. The preview shows this remaining range.

The slider stages one proposed solution in order of increasing additional power. Its smaller phases may have other feasible arrangements. Every displayed phase runs through the full facility evaluator before it can be applied. Search settings and unapplied previews are temporary. The existing plan format stores only applied selections.

## Reproducible checks

Run `node --no-warnings --test tests/facility.test.mjs tests/facilityFit.test.mjs` with Node 24. The tests cover exact shared flow equality, cross-connected constraints that defeat a greedy choice, exhaustive comparisons on small layouts, bounded search and 256 racks. The browser suite exercises target counts, keyboard operation, application, undo, changing operating mode and JSON replay.

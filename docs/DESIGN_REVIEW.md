# From a calculation to a design review

**Can a 60 kW rack move to 90 kW?** With the example allocations the answer is no. Increasing water flow alone fixes the nominal check, but the residual air load can still exceed capacity by 2.5 kW. The appeal of a review is that a second engineer can change the assumptions and reproduce that conclusion.

[Watch the recorded walkthrough](demo/workbench.mp4) · [Open the redacted example](demo/rack-review.json) · [Inspect the independent answer key](../tests/fixtures/design-reference.json)

## Run the demonstration

1. Open **Workbench**. The example assumes all electrical power becomes heat, constant specific heat, simultaneous fixed allocations, and a capture fraction between 75% and 85%. The data is illustrative.
2. Select **Nominal**. At 80% capture, water takes 72 kW. Dividing by 4.18 kJ/(kg·K) and 10 K gives 1.722488… kg/s. Against 1.60 kg/s, that leaves a 0.122488… kg/s deficit.
3. Select **More flow**. Raising flow to 1.90 kg/s resolves the nominal constraint. Select **Worst case** and expand the air limit. With 75% capture, the air path needs 90 × 0.25 = 22.5 kW against 20 kW.
4. Compare **Both upgrades** with **78 kW**. The first adds air capacity. The second keeps the original allocations. The original whole-range ceiling is min(66.88 / 0.85, 20 / 0.25) = 78.68235… kW. Water demand rises with capture and air demand falls. Each extreme therefore occurs at a different endpoint. This proof relies on the linear split and constant allocations.
5. Edit a value or source, record the rationale, and save a revision. **Export review** previews the exact data used for printing and JSON. For a clean replay, save the [example](demo/rack-review.json), open a new browser profile and use **Import JSON**. Verify the revision and outcome before importing a local copy. Reopening the same file creates an independent local entry with the original evidence ID.
6. Open **Gear and shaft**. A 20-tooth driver receiving 50 N·m at ideal efficiency delivers 100 N·m with 40 driven teeth and 150 N·m with 60. At fixed geometry both stress and twist rise by 50%. Select **Larger shaft** to see how the two constraints respond.

Treat a result at the limit as zero reserve. The rack example excludes pressure drop, pump curves, transient response, redundancy and site-specific coolant behaviour. The shaft example uses elastic torsion of a uniform solid shaft. It excludes fatigue, keyways and combined loading. Verify actual limits and properties with the responsible engineer.

## Architecture

```mermaid
flowchart TD
    A[Baseline and proposal] --> B[Validate quantities, units and fixed links]
    B --> C[Heat split → water and air]
    B --> D[Gear torque → shaft torsion]
    C --> E[Unrounded metrics, constraints and warnings]
    D --> E
    E --> F[Decision, signed margins and trace]
    F --> G[Freeze both cases, versions and rationale]
    G --> H[Local revision with project reference]
    G --> I[Preview and optional redaction]
    I --> J[Printable decision sheet]
    I --> K[JSON plus SHA-256]
    K --> L[Validate, recompute and compare]
    L -->|Match| H
    L -->|Mismatch| M[Explain failure and keep original]
    N[Versioned batch API] --> B
    O[Shared formula tools] --> P[Workspace v2 and paired runs]
    P --> Q[Optional authenticated project sync]
    R[Independent Decimal reference cases] -. CI checks .-> E
```

### What travels with a case

- A workbench revision carries two runs, the selected display units, canonical inputs, source overrides, formula and rule versions, dependency links, warnings, reviewer attribution, history reference and decision. Case IDs use the revision ID with a baseline or candidate suffix. The SHA-256 digest covers canonical JSON. Compare it with a trusted copy to detect changes. A self-reported reviewer name is not authenticated approval.
- Redaction removes personal text, attribution, parent linkage and review status. The file still includes every input, the revision ID and timestamp. Check that the numerical values themselves are safe to share. Share files directly with authorised recipients. Workbench links only select local IDs or built-in examples.
- Local plan snapshots and workbench revisions are separate from workspace backups and cloud sync. Use **Workspace → Export bundle** for a project, selected plans and reviews, or export an individual revision. See [handoff formats and limits](CAPACITY.md). Opening an older revision and saving creates a branch without replacing its source. When storage is unavailable, export from the current browser session.
- The 36 shared formula tools save paired runs inside projects. Their workspace upgrade preserves the original v1 key, validates v2 data and offers recovery for unknown files. Historical text-only entries retain their display precision. Copies remap run, workflow and evidence links. A project backup includes its saved formula comparisons.
- The public **Verification** view covers the entire catalogue and provides an inventory download. A formula gets a reference badge only on a matching equation and rule version with passing inputs, outputs, units and tolerances. Automated examples cannot establish domain approval. The inventory identifies outstanding coverage and reviewer assignments.

## Verify a checkout

Use Node 24, Python 3 and the locked dependencies. With a local server running, the browser checks exercise the four viewport widths, keyboard controls, accessible failure summary, rendered pages, 68 calculator URLs, review downloads, all 12 independent design fixtures, a new browser context, a modified file and the performance test.

```sh
npm ci
npm run verify
npm audit --omit=dev --audit-level=high
python3 scripts/design-reference.py
git diff --exit-code -- tests/fixtures/design-reference.json
npx playwright install chromium
npm start -- --hostname 127.0.0.1 --port 4315
```

Run `npm run test:browser -- http://127.0.0.1:4315` in a second terminal. To record the same walkthrough and create a redacted example, run `node --no-warnings scripts/browser/record-demo.mjs http://127.0.0.1:4315 out/demo`. Keep copies outside `out` before rebuilding Pages.

Stop the production server before building Pages in the same checkout. Run `npm run build:pages` followed by `python3 scripts/browser/serve-pages.py`. In the second terminal run `npm run test:browser -- http://127.0.0.1:4316/engineering-calculator-hub`. The static site supports local review without accounts. The [batch API](DESIGN_API.md) requires the server build.

For a disconnected meeting, build locally while online, keep the server running on localhost, and take the recording and JSON file. The **Verification** page links to a 100-edit, 20-step benchmark. Record the CPU, browser and build with the result. It measures the synthetic chain through rendering, separate from network and human review time.

## What still needs people

Use the [pilot protocol](PILOT_SCORECARD.md) with consenting participants. Before the timed tasks, observe six ordinary handoffs and record anonymous time, recurring difficulty, initial interpretation of the decision and evidence the reviewer needed. Ask a separate domain reviewer to check the answer key, scope and assumptions. Check the spoken order and announcements with a screen reader, and repeat the recovery drill using two authorised cloud sessions before relying on live sync.

The proposed investment decision stays pending until those observations, five paired reviews, 14-day repeat-use evidence and a sponsor commitment exist. A false pass pauses expansion. Team permissions, revocation and a customer-specific integration depend on pilot demand. No pilot outcomes or savings are assumed.

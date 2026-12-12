# Engineering Calculator Hub | Growth roadmap

**12 December 2026 · Planning baseline [1dea91e](https://github.com/Sebby1770/engineering-calculator-hub/commit/1dea91ec6182119e55f8931a8418cf4074dedb3e) · Proposed scope**

[Preview the current workbench](https://engineering-calculator-hub-git-codex-301c62-sebby1770s-projects.vercel.app/workbench) · [Review PR #17](https://github.com/Sebby1770/engineering-calculator-hub/pull/17) · [Watch the current 45-second demo](https://github.com/Sebby1770/engineering-calculator-hub/blob/1dea91e/docs/demo/workbench.mp4)

## 1. The next product decision

Give a hardware or facilities engineer one place to answer **“How many upgrades fit, what fails first, and can someone else reproduce that answer?”** Start by making the current workbench public and its records portable. Then test shared capacity planning with teams that have a real allocation decision. Keep the public calculator library as an entry point into these workflows.

**The measure that matters** is the number of distinct teams that complete an independently reproduced decision and bring a different real design within 14 days. Count a team once per observation window. Exclude demo imports, repeat opens, exports and the author checking their own work. Collect this through consented observation until authenticated teams are justified.

### What is actually available

| Evidence from the branch | Implication |
| --- | --- |
| The local commit, remote branch and draft PR #17 match. All seven checks passed. The workbench URL returned 200 on the preview and 404 on the [public site](https://sebby1770.github.io/engineering-calculator-hub/workbench/) at the time of the check. | Finish release review and verify the public path before promoting the new workflow. |
| [68 calculators across 13 disciplines](https://github.com/Sebby1770/engineering-calculator-hub/blob/1dea91e/README.md) and two executable workbench templates. Four guided workspace projects already cover batteries, sensors, regulators and three-phase loads. | Promote the best guided project into the next executable workflow. Reserve new calculators for observed gaps. |
| [33 fixed examples across 30 calculators](https://github.com/Sebby1770/engineering-calculator-hub/blob/1dea91e/src/data/formulaFixtures.ts). Of those 30 calculators, 27 have one example each. The other 38 catalogue entries lack a passing versioned reference set. | Deepen existing coverage as well as expanding it. Route availability, numerical reference coverage and independent review are distinct claims. |
| [152 automated tests](https://github.com/Sebby1770/engineering-calculator-hub/actions/runs/48934569574), 12 independently computed model examples, and Chromium checks on both server and static builds. | Add a named engineering review and an assistive technology walkthrough. The tests establish software behaviour within the stated cases. |
| Workbench revisions use [separate local records](https://github.com/Sebby1770/engineering-calculator-hub/blob/1dea91e/src/lib/designReview.ts). A project backup excludes them. The [batch endpoint](https://github.com/Sebby1770/engineering-calculator-hub/blob/1dea91e/docs/DESIGN_API.md) evaluates up to 20 cases independently. | A single export and a shared resource model solve different problems. Ship the handoff first. |
| The [pilot worksheet](https://github.com/Sebby1770/engineering-calculator-hub/blob/1dea91e/docs/pilot-blank.json) is blank. Optional local counters have no team identity or timestamps. | Treat adoption, time saved and willingness to pay as unknown. Obtain permission for each observed handoff. |

## 2. Flagship demonstration | Eight racks, one shared limit

The existing model evaluates one rack at a time. I ran it for all nine upgrade counts below, then summed its peak demands separately. **The aggregation is a proposed feature.** Every rack passes in isolation.

Assume eight identical 60 kW racks, each eligible for a 90 kW upgrade. Each has local ceilings of 1.90 kg/s of water and 24 kW of air cooling. They share one 12.50 kg/s water allocation and 150 kW of air cooling. All run at full load together. Use 75–85% capture, 4.18 kJ/(kg·K) and a 10 K rise. Require strictly positive headroom on both paths for this example.

| Upgrades | Total kW | Peak water kg/s | Water margin kg/s | Peak air kW | Air margin kW | Outcome |
| ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 0 | 480 | 9.761 | +2.739 | 120.0 | +30.0 | Within |
| 1 | 510 | 10.371 | +2.129 | 127.5 | +22.5 | Within |
| 2 | 540 | 10.981 | +1.519 | 135.0 | +15.0 | Within |
| **3** | **570** | **11.591** | **+0.909** | **142.5** | **+7.5** | **Last with reserve** |
| 4 | 600 | 12.201 | +0.299 | 150.0 | 0.0 | At air limit |
| 5 | 630 | 12.811 | −0.311 | 157.5 | −7.5 | Both exceeded |
| 6 | 660 | 13.421 | −0.921 | 165.0 | −15.0 | Both exceeded |
| 7 | 690 | 14.031 | −1.531 | 172.5 | −22.5 | Both exceeded |
| 8 | 720 | 14.641 | −2.141 | 180.0 | −30.0 | Both exceeded |

**How to check it.** With n upgrades, total power is 480 + 30n kW. Peak water is 0.85 × power / (4.18 × 10) kg/s. Peak air is 0.25 × power kW. Water and air maxima occur at opposite capture endpoints. Compare each maximum with its own allocation. Keep raw precision until display. Do not add the two maxima or assume they happen at the same capture fraction.

**The executive interaction.** Start at three upgrades. Let the reviewer select four and find the 0 kW air margin. Raise the shared air allocation from 150 to 155 kW. Four upgrades now have 5 kW air and about 0.299 kg/s water headroom. Try five. Increasing air alone cannot solve the water deficit. Export the two alternatives and replay them on a clean device.

**Boundary.** These are illustrative steady-state screens. The maxima are conservative when all endpoints are simultaneously attainable within each path. Coupled controls, differing fluids, redundancy, transient behaviour, hydraulic distribution and operating reserves need site-specific inputs and independent review. A missing allocation produces “Incomplete”. Zero is “At limit”. The example does not authorise equipment changes.

### Product design for this workflow

- **Overview.** An eight-position rack diagram and accessible table show current load, proposed load and which water branch and air zone each rack shares. Keyboard controls toggle upgrades. The mobile view shows the decision first and keeps one editable rack in focus.
- **Decision.** Show local exceptions, group exceptions and smallest reserve per physical quantity. Make an at-limit state as easy to identify as a failure. Selecting a margin reveals contributing rows and the exact assumption that governs it.
- **Alternatives.** Compare the current layout, an upgrade set and an allocation change side by side. Show which upgrades fit with the entered reserve rule. When racks differ, label the search as evaluating a specified set unless an exact optimiser has proved an optimum.
- **Handoff.** Show the change in inputs, results, model versions, source and reviewer notes in one report. Include a printable first-page decision, with the technical appendix and machine-readable cases attached.

## 3. The first 90 days

Assume one experienced full-time developer, a domain reviewer for two hours each week, and access to five consenting pairs. Estimates are engineering days. The core below totals **52 days**, leaving 12 to 13 weekdays in a 90-day window before holidays for feedback, release work and rework. The last two pilot weeks require elapsed time. If reviewer access slips, keep the shared-capacity model experimental. Start the export design as soon as the release audit is done. Use the table below to schedule a single developer. Move optional work if public holidays reduce available days.

| Window | Deliverable | Exit test |
| --- | --- | --- |
| Days 1–14 · **9 days** | R1–R3 and H1. Review the release, observe six handoffs, define the export format and draft a shared-capacity answer key. | A visitor opens Workbench from the public home page, or a documented release blocker remains. At least three observations show the same decision problem before committing to it. |
| Days 15–35 · **15 days** | H2–H3 and Q1–Q2. Package a workspace project and selected reviews into one export. Add recovery and strengthen the evidence suite. | A clean profile reproduces both workflows from one file, including warnings, parent links and omissions. A failed import leaves existing work untouched. |
| Days 36–60 · **16 days** | C1–C3 and C5. Deliver the eight-rack prototype, group constraints and scenario comparison using a fixed example. | The entire table above passes. Changing air capacity changes the fourth decision. A reviewer finds the governing source using a keyboard. |
| Days 61–75 · **9 days** | P1, C4 and G1. Run five paired reviews against one frozen version. Add CSV mapping separately and publish three worked examples. Start each follow-up clock on the initial test day. | Report individual outcomes, every false pass, missed warnings and the paired median. The last initial task finishes by day 75. |
| Days 76–90 · **3 days** | P2. Observe repeat use, fix the principal failure, retest one unseen case and make a written investment decision. | Separate real second cases from demo replays. Confirm whether a sponsor will back one further workflow. |

### Implementation backlog

Use the IDs below when splitting work into pull requests. Dependencies refer to earlier IDs. Independent review is a separate responsibility from implementation.

| ID | Days | Depends on | Work and acceptance |
| --- | ---: | --- | --- |
| R1 | 2 | — | Compare PR #17 with [#9](https://github.com/Sebby1770/engineering-calculator-hub/pull/9) and [#10](https://github.com/Sebby1770/engineering-calculator-hub/pull/10). Document any unique behaviour, pick a public URL, record a rollback commit and keep dependency upgrades separate. |
| R2 | 2 | R1 | Complete a screen-reader pass, independent calculation review and a two-device recovery drill with authorised test accounts. After approval, release and check home, workbench, verification, import and calculator deep links at the public subpath. Restrict cloud claims if recovery remains untested. |
| R3 | 2 | — | Observe six real handoffs. Record anonymous role, task, baseline time, first confusing assumption and recurring constraint. Obtain permission before retaining examples. Switch the flagship to battery or sensor review if shared budgets do not recur. |
| H1 | 3 | R1 | Define a versioned project manifest with a project snapshot, ordered review IDs, parent IDs, per-file digests, sizes and explicit omissions. Preserve standalone v1 review and v2 workspace readers. |
| H2 | 4 | H1 | Build export preview, redaction and import-as-copy. Remap local references and preserve original evidence IDs. Unknown versions are offered for recovery and excluded from verified results. |
| H3 | 3 | H2 | Exercise duplicates, missing parents, quota errors, interrupted imports, maliciously large files and two-tab retries. One committed manifest must expose either the entire new copy or none. |
| Q1 | 4 | R1 | Give the 30 shared formula tools at least three valid numerical reference examples each, including boundary or alternate-mode behaviour. Add at least one separate invalid-input test per tool. Test a changed unit, sign and scale factor. |
| Q2 | 4 | Q1 | Extend the versioned verification contract to six specialist tools. Start with power, voltage divider, Ohm’s law, RC time constant, series and parallel resistance. Require three independent examples each, typed outputs and stable replay. Target 36 covered tools and at least 108 valid examples. |
| C1 | 3 | R3 | Model each rack’s identity, local limits, water branch, air zone and operating state. Validate all memberships, units and capacities before computing a group outcome. Have a second engineer solve the example independently. |
| C2 | 4 | C1 | Evaluate each rack with the existing engine. Compute separate branch and zone extremes using unrounded values. Test reordered rows, missing memberships, duplicated IDs, an inactive path, and locally failing racks inside otherwise passing groups. |
| C3 | 5 | C2 | Build the diagram, accessible table, constraint details and change history. Show “3 within / 4 at limit / 5 over” in a reproducible example. Test keyboard, reduced motion and the four existing viewport widths. |
| C4 | 3 | C2 | Accept one redacted CSV format with a unit row and stable item IDs. Show column mappings, invalid rows and ignored columns before committing anything. Safely escape spreadsheet exports. |
| C5 | 4 | C3, H3 | Compare two layouts and an allocation alternative. Export one bundle with the grouped evidence, governing endpoints and linked warnings. Verify the result in an empty browser and on the static site. |
| G1 | 3 | C3 | Publish three practical entry points covering the shared cooling example, the beam precision regression and a linked drivetrain change. Each opens with example inputs, shows model limits and offers a sample file. |
| P1 | 3 | C5, R2 | Conduct the paired study. Alternate task order, use equivalent keyed examples, record abandonments and score correctness before revealing time. Keep raw notes private. |
| P2 | 3 | P1 | Reproduce and fix the highest-impact failure. Re-test it with an unfamiliar reviewer. After the 14-day window, publish aggregate evidence, limitations and the next funding decision, subject to participant consent. |

**If time runs short**, protect release quality, the portable project, the numerical suite and the pilot. Defer the diagram polish, general CSV mapping and extra acquisition pages. A manual import of the agreed sample is sufficient to test demand.

## 4. Engineering plan

### Preserve one trustworthy record

- Keep the calculation engines pure. Use `src/lib/designEngine.ts` for individual cases and a separate reducer for group membership, simultaneous loads and constraints. Keep shared limits out of individual rack inputs. Use stable IDs and quantity kinds.
- Use the existing `src/lib/designReview.ts` replay validator before trusting any stored value. Add explicit bundle and aggregate-model versions. Display both the historical output and the current rerun on model changes, with a new draft for every changed governed assumption.
- The standalone review reader caps input at 256,000 bytes. The workspace API caps its body at 512,000 bytes. The current batch API caps requests at 20 cases and 32 KiB. Keep these limits explicit. Do not concatenate large bundles into a single sync request. Test byte budgets before writing.
- For larger local collections, evaluate indexed storage with transactional writes and a lightweight list of revision metadata. Today opening the review list replays every local file. Benchmark 10, 100 and 500 revisions, then load full records only when selected. Preserve recovery of unreadable originals.
- Keep the static export useful without server APIs. Use a single canonical public home for discovery and a clear link to the hosted service for authenticated features. Explain which records are local, backed up or shared at the point of saving.

### Set a release standard

| Area | Proposed requirement |
| --- | --- |
| Numerical trust | Maintain a fixed external answer key, input domain, unit contract, model version, reviewer status and test for each limit boundary. A tolerance for replay must never turn a failure into a pass. |
| Accessibility | Preserve labels and table equivalents for diagrams. Test VoiceOver with Safari and one Windows screen reader, keyboard-only completion, high zoom, contrast and reduced motion. |
| Speed | Keep the existing 20-step benchmark under its 150 ms p95 target. Add a separate end-to-end target under 200 ms p95 for 100 real edits of a 20-rack case on a named mid-range device. Report both measurements separately. |
| Recovery | Exercise quota failure, offline edits, stale versions and duplicate uploads. A failed restore preserves the previous state and offers a downloadable recovery copy. |
| Privacy | Make all study collection voluntary. Exclude design values and free text from telemetry. Never imply a typed name authenticates an approval. Require authorisation checks before team access and test revocation against already-issued links. |

## 5. Growth over twelve months

### Months 4–6 | Reuse the same review workflow

Select the first additional workflow using observed repeat demand. A battery budget already has a guided template. Link load demand, conversion loss, usable energy, wire drop and board loss. Check that energy losses are counted exactly once. A sensor front end is the alternative. Link divider loading, filter response, source impedance and ADC range, while clearly separating resolution from measurement accuracy.

Target **four executable workflows** including the existing two, shared cooling and one new electronics review. Grow coverage to **50 of the original 68 tools** with three valid examples each. Publish the report of coverage gaps as well as successful checks.

### Months 7–9 | Build team review only when teams need it

Require two independent teams to request the same collaboration control and one sponsor to define a paid success criterion. Start with a private project invitation, author/reviewer/viewer permissions, comments tied to a specific result, an immutable decision log, expiry and revocation. Prove an ex-member cannot open a new revision or restore a backup. A downloaded file cannot be remotely revoked. Keep a local-file handoff available.

### Months 10–12 | Grow the catalogue and integrations selectively

Aim for **six executable workflows** only if each has a repeat user. Possible additions are a regulator and board thermal budget and a sensor front end. Bring all original calculators into a suitable evidence programme. For symbolic, numerical and network tools, test equivalent expressions, convergence, invalid domains and reference vectors as appropriate.

An **80-tool stretch target** permits 12 net additions. Prioritise missing steps such as duty-cycle load profiles, connector loss, ADC settling, sensor uncertainty and parallel-path cooling. Admit a new tool only when a named workflow needs it, an owner can maintain it and a reviewer can check it. Each addition starts with its own reference suite. Do not count aliases or output modes as new tools.

Offer a documented client for `/api/v1/evaluate` and one spreadsheet or engineering-software integration when a partner supplies an anonymised input file, an integration owner and an acceptance test. Keep the current endpoint backward-compatible. Defer arbitrary graph editing and AI-written recommendations until repeated workflows justify them. If a text assistant is tried later, require it to cite existing evidence IDs and let humans decide.

## 6. Distribution, business model and decision rules

| Experiment | What to ship | What would justify more investment |
| --- | --- | --- |
| Search to worked example | Connect each of the three new worked examples to related calculators and a reproducible public file. | Review 20 consented new-user sessions. At least 8 people reach a correct comparison unaided. Investigate the first failed step for everyone else. |
| Review handoff | Give five pairs equivalent cases and the export without coaching. | Meet all pilot gates below. A download alone does not count as a completed review. |
| Project continuity | Demonstrate clean recovery on a second device. Keep local files, sources, evidence and basic replay free. | Ask five repeat users to try the existing US$9/month Pro offer after recovery works. Record actual decisions and reasons, separately from expressions of interest. |
| Team and partner use | Offer a small private pilot for the most frequently requested control or import. | Two teams independently request it, one assigns a sponsor and the pilot has a clear end date. |

**How the pilot scores borderline cases.** The scorecard accepts pass or fail. For this example the question is whether both paths retain positive reserve. A complete case at the limit scores as a fail, with “At limit” still visible in the interface. Key a case with three upgrades as pass and a case with four or five upgrades as fail. Check missing allocations separately as “Incomplete” before the timed tasks. Count an abandoned attempt on a complete case as a failure.

**Existing pilot rules.** Use the [paired study protocol](https://github.com/Sebby1770/engineering-calculator-hub/blob/1dea91e/docs/PILOT_SCORECARD.md) and `npm run pilot -- /private/path/observations.json`. Require at least two teams, four of five correct, unaided Hub decisions within five minutes with both limits and the governing source identified, zero false passes, zero missed critical warnings, a median paired time reduction of at least 30% among pairs correct on both tasks, and three of five pairs returning with a different real case by day 14. Report the number eligible for the median. These are directional pilot thresholds.

**Decision at day 90.** Pause expansion after a false pass, reproduce it and retest a fix. Repair unclear evidence when the model is correct but misunderstood. Narrow to a single import or handoff if teams return but the time saving is weak. If no one brings a real second case, stop team and integration spending. If the gates pass, seek one sponsor for the next workflow.

**Economics.** Calculate recovered hours as completed reviews per month × median net minutes saved / 60, after allowing for extra preparation. Multiply by an agreed loaded hourly rate to estimate capacity value. Report training, support and integration costs separately. Time freed up is not a cash saving until the organisation can actually realise it.

## 7. The next five working days

1. **Release audit.** Compare overlapping pull requests, run the production and subpath checks, document rollback and choose the canonical URL.
2. **Handoff rehearsal.** Give the redacted file to a second engineer, time the replay and record where the explanation fails. Ask them to challenge one source.
3. **Field observation.** Obtain the first three consented handoffs. Check whether people actually share cooling, power or other capacity budgets.
4. **Reference work.** Check the three, four and five upgrade cases independently. Draft the project manifest and freeze examples of a missing review, a duplicated import and an unsupported version.
5. **Decision review.** Complete the next three observations or record recruitment as open. Select the highest-frequency decision, assign an owner and identify what evidence would end the trial.

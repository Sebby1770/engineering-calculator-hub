# Paired review scorecard

The [five-row worksheet](pilot-blank.json) is empty. The targets below are proposed pilot gates. No reviewer outcomes have been measured.

## Run the study

Recruit five consenting author–reviewer pairs from at least two teams. Give each pair two equivalent cases with independently solved answer keys. Alternate who starts with the spreadsheet and who starts with the Hub, following the order in the worksheet. Include a deliberately failing Hub case. A separate scorer should assess each explanation without seeing the time.

Copy the worksheet to a private location outside the checkout. Use anonymous pair and team codes. Keep names, source values, customer files and project identifiers out of the worksheet. Run the scorer from the repository root using Node.js 24.

```sh
node scripts/score-pilot.mjs
node scripts/score-pilot.mjs /path/to/observations.json
```

The first command reads the blank worksheet and reports pending gates. The second reads your local observations. Both write JSON to standard output. The scorer omits team codes and free-text friction notes from its report.

## Record each attempt

Set `team` to an anonymous code of at most 32 letters, digits, underscores or hyphens. Complete `sheet` and `hub` separately. Leave unobserved values as JSON `null`.

| Field | Observation |
| --- | --- |
| `expected` | Independent keyed decision, `pass` or `fail`. |
| `decision` | Recorded decision, `pass`, `fail` or `abandoned`. |
| `seconds` | Positive time from opening the handoff to a recorded answer. May be null for abandonment. |
| `bothLimits` | Did the reviewer identify both limits? |
| `sourceIdentified` | Did they trace the shortfall or governing assumption to its source? |
| `unaided` | Did the reviewer answer without coaching? |
| `missedCriticalWarnings` | Number of missed critical warnings. Enter zero only after checking. |

Record criteria as JSON booleans. A correct attempt requires the keyed decision and all three criteria. Count abandoned attempts as failures. A pass on a keyed failure counts as a false pass even when the explanation also misses a criterion.

For each pair record `followUpDays` as whole days observed after the initial review. Use day zero for that review date. For the first different, real project using the pair’s own assumptions, set `secondCase.kind` to `real` and `secondCase.day` to the elapsed day. Use `demo` for a supplied example replay if that is all they tried. Leave kind and day null when no follow-up case occurred. The observation becomes conclusive on a qualifying return or after 14 full days. Use `friction` for a brief anonymous note about the first wrong turn or missing evidence.

## Interpret the score

- Four of five Hub reviewers must answer correctly within 300 seconds. A false pass in either workflow pauses expansion immediately. Reproduce it, correct the defect and test with a fresh reviewer. A missed critical warning requires investigation and repair.
- For each pair with both answers correct, compute 100 × (sheet seconds − Hub seconds) / sheet seconds. The median of those percentages must reach 30%. For an even count, average the middle two percentages. The report shows every attempt, failure counts and the number of eligible pairs. No eligible pairs means no measured median.
- At least three pairs must bring a real case by day 14 inclusive. Late returns and demo replays do not qualify. Missing observations leave gates pending.
- A passing score authorises a sponsor discussion about one limited follow-up. A weak repeat or timing result suggests narrowing the workflow. Zero qualifying repeat cases calls for stopping expansion. Check the individual friction notes before choosing the next test.

The five-pair result is directional. Track release checks independently. Reproduce every reference fixture on both server and static builds. Record device, build and sample size for a 20-step local benchmark over 100 edits, with a target p95 below 150 ms.

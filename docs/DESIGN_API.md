# Design evaluation API

`POST /api/v1/evaluate` runs up to 20 cooling or drivetrain cases against a pinned engine version. The endpoint accepts JSON and returns a single ordered batch. Each result includes canonical inputs, unrounded metrics, rule and equation versions, dependency links, limit checks, reasons and model warnings. A failed engineering check is a successful evaluation with status `fail`.

## Run locally

Use Node.js 24 in the repository root. Run the following commands in one terminal. The evaluator requires no service credentials.

```sh
npm ci
npm run dev
```

In a second terminal, send these two cases to the development server. For a local production build, run `npm run build` followed by `npm start`. The GitHub Pages static export runs calculations in the browser and has no API server.

```sh
curl --fail-with-body http://localhost:3000/api/v1/evaluate \
  -H 'Content-Type: application/json' \
  --data-binary @- <<'JSON'
{
  "engineVersion": "1.0.0",
  "cases": [
    {
      "id": "more-flow",
      "template": "rack",
      "inputs": {
        "powerKw": 90, "capturePct": 80, "minCapturePct": 75, "maxCapturePct": 85,
        "flowKgS": 1.9, "airKw": 20, "cpKjKgK": 4180, "riseK": 10
      },
      "units": { "cpKjKgK": "J/(kg·K)" }
    },
    {
      "id": "drive-40",
      "template": "drive",
      "inputs": {
        "teeth1": 20, "teeth2": 40, "torqueInNm": 50, "rpmIn": 1000,
        "efficiencyPercent": 100, "diameterMm": 30, "lengthM": 0.8,
        "shearModulusGpa": 80, "stressLimitMpa": 25, "twistLimitDeg": 1
      }
    }
  ]
}
JSON
```

The response contains `engineVersion` and `results`. Find results by their input `id`. The rack has `nominalStatus: "pass"` and `rangeStatus: "fail"`. Its `rangeAir` check shows a −2.5 kW margin. The drivetrain passes with 100 N·m of output torque. Use `metrics[].id` and `checks[].id` for integration. A margin equals capacity minus demand. Exactly zero gives `limit`, a distinct status with no headroom.

## Contract

- Supply all the inputs shown for each template. Use a unique case ID of 1–64 letters, digits, underscores, dots or hyphens. The optional `units` map applies to the supplied values only. Omitted units default to the units encoded in each input name. Capture and efficiency use percentages, specific heat uses kJ/(kg·K), and temperature rise uses K.
- The optional `links` array pins the dependency fields returned by a previous evaluation. Omit it to use the template defaults. For the drivetrain the exact link is `{"fromNode":"gear","outputId":"outputTorque","toNode":"shaft","inputId":"torqueNm"}`. Each version accepts its own fixed links.
- The rack range applies the highest capture fraction to water and the lowest to air. The drivetrain uses one operating point and repeats its nominal status in the range field. Check model assumptions and warnings before acting on any result.

## Errors

An invalid case rejects the complete batch. The response includes `error` and, for case validation, its zero-based `index`. HTTP 400 indicates a malformed request, 403 a foreign browser origin, 409 an unsupported engine version, 413 more than 32 KiB, 415 a media type other than JSON and 422 an invalid case. A best-effort per-instance limit allows 60 requests per client IP per minute. On HTTP 429, use the `Retry-After` header.

## Independent numerical reference

The [answer key](../tests/fixtures/design-reference.json) contains ten rack cases and two gear-to-shaft cases. Independent human review is pending. The [reference generator](../scripts/design-reference.py) uses 48-digit Python decimal arithmetic, watts and joules for cooling, and closed-form shaft equations in N·mm and MPa. It has no dependency on the application.

Run `npm test` to compare every metric and signed margin against the checked-in decimal strings. Numeric agreement requires an absolute difference at most 10⁻¹² × max(1, |reference|). Each status must match exactly, including at the operating limit. To reproduce the table separately, run `python3 scripts/design-reference.py` and inspect `git diff -- tests/fixtures/design-reference.json`. Regular tests require only Node.js.

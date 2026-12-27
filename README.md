# Engineering Calculator Hub

**Live site:** [https://sebby1770.github.io/engineering-calculator-hub/](https://sebby1770.github.io/engineering-calculator-hub/)

Try 68 calculators across 13 disciplines. Connect 36 of them in multi-step calculations, compare designs across five planners and share reproducible reports. Calculations and project reports work locally in the browser.

## How deep does a beam need to be?

[Move a 10 kN load](https://sebby1770.github.io/engineering-calculator-hub/beam/) along a four-metre span. At the centre, the 60 × 100 mm example section clears the bending stress check but deflects 13.33 mm against an 11.11 mm limit. Choose **Pin baseline** and **Apply 107 mm** to inspect the first passing whole-millimetre depth. [Read the model assumptions and limits](docs/BEAM.md).

![Beam planner with movable point load, force, moment and displacement plots, and section depth sizing](docs/demo/beam.png)

[Compare depth and load in Design lab](https://sebby1770.github.io/engineering-calculator-hub/lab/?example=beam). Select **Trade-offs**, then hold the load at 10 kN. On this 10 mm grid the first passing sample is 110 mm. Require 2 mm of extra deflection margin and it moves to 120 mm. [Open the three-option study](public/examples/beam-tradeoffs.json) using **Open JSON**.

## Follow a change through a system

[Try the pump chain](https://sebby1770.github.io/engineering-calculator-hub/chains/?example=pump). Change rainfall intensity to see runoff, pump power and battery runtime update together. The connection into the battery step converts kW to W. Use **Start a chain** on a supported calculator to carry over your own inputs. [See how links, units and warnings work](docs/CHAINS.md).

![Linked runoff, pump power and battery runtime with editable steps](docs/demo/chains.png)

## Which combinations actually work?

[Open Design lab](https://sebby1770.github.io/engineering-calculator-hub/lab/) and select **Nearest fit**. In this rover example, 41 of 99 cable and load combinations meet every constraint. The shortest move on the grid reduces wire resistance from 120 to 100 mΩ and keeps the 320 W climb. It leaves just 0.112 V at the converter above the minimum.

![Design lab map of 99 rover scenarios, with the original cable selected and energy, current and voltage margins](docs/demo/design-lab.png)

Choose **Widest buffer** to inspect the largest square of passing samples. Its centre requires a different climb load. If that load is fixed, choose **Trade-offs** and hold it at 320 W. Set a 0.5 V reserve to see the feasible set shrink to 28 combinations. [Reopen the reserve study](public/examples/rover-reserve.json) using **Open JSON**. [Read the model and selection rules](docs/DESIGN_LAB.md).

| Try a workflow | What to do |
| --- | --- |
| [Explore a formula](docs/FORMULA_STUDIES.md) | Find a battery load that allows eight hours of service. Compare it with the starting design and save both runs. |
| [Load a rack schedule](docs/FACILITY_CSV.md) | Open **Rack CSV** in Facility capacity, preview [the example inventory](public/examples/rack-inventory.csv), then test an upgrade change. |
| [Send a decision for review](docs/DECISIONS.md) | Capture the project, selected cases, assumptions and decision notes in one file. Reopen it to reproduce the numbers. |
| [Verify results on this device](docs/REPLAY.md) | Run 122 formula cases and 13 planner cases. Inspect measured values, tolerances and expected shortfalls. |

## Review a rover field trial

[Open the read-only report](https://sebby1770.github.io/engineering-calculator-hub/report/?example=rover) and choose **Needs attention**. The rover has 44.29 Wh left after four rounds, yet the climb pulls the converter input 0.24 V below its minimum. The 6 V pressure sensor also exceeds the ADC input range.

![Rover report with a 0.238 V converter shortfall and a 0.57 V ADC overrun](docs/demo/project-report.png)

Select **Pinned 1** on each record to test a lower-resistance cable and a revised sensor filter. Inspect the changed inputs and margins, download **Checks CSV** or use **Print / PDF**. **Decision record** preserves the chosen cases and notes in a downloadable file. **Import as copy** saves the original designs and their alternatives in a new local project.

[Download the rover bundle](public/examples/rover-field-trial.json) · [Project report and handoff guide](docs/PLANNERS.md)

| Open a live example on the homepage | Explore in the planner |
| --- | --- |
| [Beam planner](docs/BEAM.md) | Move a load, inspect internal forces and size a solid rectangular section. |
| [Rack capacity](docs/CAPACITY.md) | Fit upgrades within existing limits or size shared cooling for a target reserve. |
| [Facility capacity](docs/FACILITY.md) | Compare normal operation with an outage and optimise upgrades across rows, branches and zones. |
| [Battery mission](docs/BATTERY.md) | Size the cycle count and trace losses from wiring, connectors, PCB and conversion. |
| [Sensor signal chain](docs/SENSOR.md) | Inspect the loaded divider, filter and ADC. Check tolerances and try suggested components. |

## Will a 6 V pressure sensor clip a 3.3 V ADC?

Open **Planners → Sensor signal chain** and choose **Clipped input**. Pin the baseline, apply the suggested resistor and capacitor, then compare the voltage range, timing and bandwidth. Trace the step and frequency plots with the arrow keys.

![Sensor planner with a loaded voltage divider, step response and editable ADC settings](docs/demo/sensor.png)

## Can a 24-rack hall survive a power module outage?

**Planners → Facility capacity** starts with three rows that all have positive cooling margins. Take one feed module offline and the hall is 10 kW short. Add a module for 840 kW of headroom or defer a single rack upgrade for 20 kW. Pin the baseline, change the reserve, and inspect which group becomes the next constraint.

![Facility planner showing three passing rows, one power shortfall and two ways to clear it](docs/demo/facility.png)

**Try the complete project** in **Workspace → Preview example project → Import as copy**. It includes a rack review, three editable planner snapshots and a paired battery calculation. The [downloadable project](public/examples/compute-hall.json) also works with **Import bundle**. See the [model assumptions and worked example](docs/PLANNERS.md).

## How long can the inspection rover run?

**Planners → Battery mission** models a repeating sequence of loads. The sample pack completes four inspection rounds with 65.97 Wh remaining. A fifth round exceeds its usable energy. Lower the current limit to 14 A to see why the climb can fail even with energy in reserve.

![Battery mission planner showing energy, peak current and a discharge trace for four rover inspection rounds](docs/demo/battery.png)

## How many racks can you upgrade?

Every rack in the example passes its individual cooling check. Together they can exceed the shared budget. Choose **Racks** on the homepage, select an upgrade and use **Open planner** to keep that selection.

![Eight racks with five upgraded, showing shortfalls of 0.311 kg/s of water and 7.5 kW of air capacity](docs/demo/rack-capacity.png)

1. Start with three upgrades. At 570 kW, the row has 7.5 kW of air cooling left.
2. Add a fourth upgrade. Shared air reaches its limit. Increase the air allocation from 150 to 155 kW to restore 5 kW of reserve.
3. Add a fifth upgrade. Water is now short by 0.311 kg/s. Select **Apply best fit** to find a layout with positive reserve on every local and shared limit.
4. Pin alternatives and export the plan. Open it in another browser to recompute the limits from the input data.

[Importable four-layout example](docs/demo/row-plan.json) · [Planner assumptions, optimiser and file formats](docs/CAPACITY.md)

## Try a design review

Can a 60 kW rack carry 90 kW with more water flow? Open **Workbench** and select **More flow**. At 80% capture, both paths fit. At the low end of the capture range, the air system falls short by 2.5 kW. Expand **Trace this limit** to see why, compare alternatives and export a replayable case.

[Walkthrough and architecture](docs/DESIGN_REVIEW.md) · [Recorded demo](docs/demo/workbench.mp4) · [Redacted example](docs/demo/rack-review.json) · [Batch API](docs/DESIGN_API.md) · [Pilot protocol](docs/PILOT_SCORECARD.md)

![Rack cooling review showing nominal success and a 2.5 kW air deficit across the range](docs/demo/workbench.png)

The linked gear and shaft review uses the same comparison, evidence and replay controls. In **Workspace**, use **Export bundle** to take one project, selected plan snapshots and workbench revisions to a second browser. Individual reviews also transfer as JSON. Workspace projects preserve paired comparisons from the 36 shared formula tools. **Verification** lists all 68 tools, distinguishing the 122 passing reference cases from gaps in coverage. All examples are for screening and require independent engineering review before real-world use.

## Growth roadmap

The [original 90-day plan](docs/GROWTH_ROADMAP.md) records the baseline before project bundles, shared rack planning and expanded numerical coverage. The [paired review study](docs/PILOT_SCORECARD.md) covers the next step of measuring whether other engineers can reproduce decisions. The [six-page overview (PDF)](docs/GROWTH_ROADMAP.pdf) also covers the proposed 12-month expansion.

## Tech Stack

- **Next.js** (App Router) with static prerendered calculator pages
- **TypeScript** for type safety
- **Tailwind CSS** for styling
- **Dark/Light mode** with system preference detection
- **Stripe Checkout** optional server-side integration
- **GitHub Pages** static export of the calculators (`npm run build:pages`)

GitHub Pages hosts the browser tools at `/engineering-calculator-hub/`. Stripe checkout, account APIs, and Pro cloud sync need the Node server (Vercel / `next start`). Local workspace still works on Pages.

## Features

### Calculators

- **Mechanical**: Simply supported beam (midspan point load), gear train, solid-shaft torsion, and helical compression spring (Wahl)
- **Civil & Structural**: Manning rectangular channel, Euler buckling, rational runoff (Q = CiA/360), and rectangular section modulus
- **Thermofluids**: Ideal-gas solver, Bernoulli velocity, Darcy–Weisbach, Carnot efficiency, and counterflow LMTD heat exchanger
- **Materials & Chemical**: Reynolds number / regime, solution dilution, linear thermal expansion, and stress–strain with elastic modulus and safety factor
- **Electrical**: Ohm's Law (with steps), tolerance-aware E24 Voltage Divider Designer, Resistor Color Code, RC Time Constant, Power, Parallel/Series Resistors, LED Resistor Designer, PCB Trace Drop, Three-Phase Power, Battery Runtime, temperature-aware Wire Voltage Drop, and Regulator Thermal Designer
- **Mathematics**: Universal Calculator (smart mode), Equation Solver, Scientific Calculator, Log Calculator, Binary/Hex/Decimal Converter
- **Calculus**: Derivative, Integral, Limit, ODE Solver, Taylor Series
- **Geometry**: Triangle Solver, Circle, Pythagorean Theorem, 3D Volume, Distance
- **Linear Algebra**: Determinant, Matrix Inverse, Matrix Multiply, Linear System Solver, Dot/Cross Product, Eigenvalues
- **Physics**: Energy, Frequency, Wavelength
- **Conversions**: Engineering Unit Converter (13 quantities, including absolute temperatures and temperature differences), dB↔Voltage, Frequency↔Period
- **Signals & Systems**: Series RLC Resonance, ADC Resolution, RC Low-Pass Filter Designer, and Op-Amp Gain Checker
- **Digital & Networking**: Binary (bitwise / two’s complement), Boolean algebra (truth table + SOP), IPv4 subnetting (CIDR, splits, VLSM)

### Engineering Workspace

- Save any calculated result into a named design project
- Preserve structured inputs, outputs, worked steps, warnings, formula version, timestamp, assumptions, and review status
- Reopen supported professional calculations with the exact captured values
- Start from guided sensor/ADC, battery, regulator/thermal, and three-phase project packs
- Duplicate projects, back up calculation records, and safely import projects as copies
- Save scenarios from all five planners as local snapshots. Ordinary workspace backups and cloud sync exclude snapshots and workbench reviews.
- Compare pinned cases and review baselines in **Project report**. Export checks as CSV or print the selected cases.
- Export evidence packs as CSV or JSON, or bundle a project with up to 32 snapshots and 32 reviews for a fresh local copy
- Print a clean review-ready sheet or save it as PDF
- Local-first by default: no account is required and calculations stay on the device
- Optional Pro cloud backup through an authenticated, size-limited server route

### SEO Optimization

- Dynamic meta tags per calculator page
- JSON-LD structured data (WebApplication, FAQPage, BreadcrumbList)
- Auto-generated sitemap.xml and robots.txt
- Clean URL structure: `/ohms-law-calculator`
- Internal linking via related calculators and footer
- SEO-optimized titles, descriptions, and keywords
- FAQ sections on every calculator page

### Monetization

- **Free**: every core calculator, worked steps, local projects, and exports
- **Pro**: Stripe subscription for secure cloud backup, up to 100 synced projects, device-to-device recovery, and priority requests
- **Future Team / Embed**: shared templates, review history, branded reports, and white-label manufacturer calculators
- **Ads**: optional and disabled by default; kept secondary to subscription and partner revenue

### Optional Ad Placements

5 ad placement zones ready for any provider:

1. **Top banner** — above calculator content
2. **Sticky sidebar** — desktop only, follows scroll
3. **In-content** — between calculator and formula explanation
4. **Footer** — site-wide footer ad
5. **Between cards** — between related calculator listings

Supports:

- **Google AdSense** (ready-to-use integration)
- **Ezoic** (placeholder IDs configured)
- **Mediavine** (site ID slot)

### Smart Math Engine

- Auto-detects equations, derivatives, integrals, limits, matrices, and simplification
- Step-by-step work shown with labeled stages (discriminant, factoring, Gaussian elimination, etc.)
- Richardson extrapolation for sharper limit estimates
- Symbolic + numeric paths for integrals and derivatives

### User Features

- Global accessible calculator finder (`Cmd/Ctrl+K`) with ranked formula, unit, symbol, and multi-word search
- Filter the library by discipline, search, favourites or recent use. The URL preserves filters and the number of visible calculators.
- On 36 engineering formula tools, calculate a case, choose **Set baseline**, change an input, and calculate again to see differences in the original units. A baseline lasts for the current calculator visit.
- Copy result to clipboard
- Share calculator via Web Share API or clipboard
- Save favorites (localStorage)
- Save results into local design projects
- Add engineering assumptions and notes
- CSV, JSON, and print-to-PDF project export
- Keyboard input support
- Responsive on all devices

### Performance

- Static page generation (SSG) for all calculator pages
- Per-calculator lazy chunks so a route does not download every calculator implementation
- Lazy-loaded ad units (IntersectionObserver)
- Minimal JavaScript bundle
- Font preloading
- No layout shift from ad placeholders

## Quick Start

```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Run tests, lint, type checks and a production build
npm run verify

# Run deterministic calculator and workspace tests
npm test

# Build for production
npm run build

# Preview production build after running build
npm run start
```

## Native Mac App

A SwiftUI Mac version lives in `macOS/`. It includes a bundled hero image plus all native calculator tools from the web app:

- Ohm's Law
- Power
- Voltage Divider
- Resistor Color Code
- RC Time Constant
- Series Resistors
- Parallel Resistors
- Universal
- Scientific
- Logarithms
- Base Converter
- Energy
- Frequency
- Wavelength
- dB to Voltage
- Voltage to dB
- Frequency and Period

Build and run it with Xcode:

```bash
cd macOS
xcodegen generate
open EngineeringCalculatorHubMac.xcodeproj
```

The runnable scheme is `EngineeringCalculatorHubMac`.

## Project Structure

```
src/
├── app/
│   ├── layout.tsx          # Root layout with fonts, meta, AdSense script
│   ├── page.tsx            # Homepage with search, categories, listings
│   ├── globals.css         # Tailwind + custom styles
│   ├── sitemap.ts          # Auto-generated sitemap
│   ├── robots.ts           # Auto-generated robots.txt
│   ├── not-found.tsx       # 404 page
│   ├── about/              # About page
│   ├── privacy/            # Privacy policy
│   ├── terms/              # Terms of use
│   ├── checkout/           # Stripe success/cancel pages
│   ├── api/
│   │   ├── checkout/       # Stripe Checkout session route
│   │   ├── stripe/webhook/ # Stripe webhook receiver
│   │   └── health/         # Health check
│   └── [slug]/
│       ├── page.tsx        # Dynamic calculator page (SSG + metadata)
│       ├── loading.tsx     # Route loading state
│       ├── error.tsx       # Recoverable calculator error boundary
│       └── CalculatorPageClient.tsx  # Lazy client component router
├── components/
│   ├── ads/
│   │   ├── AdUnit.tsx      # Core ad component (lazy loading, multi-provider)
│   │   └── index.tsx       # Named exports: AdBanner, AdSidebar, etc.
│   ├── calculators/
│   │   ├── CalculatorLayout.tsx  # Reusable page layout with all sections
│   │   ├── OhmsLawCalc.tsx
│   │   ├── VoltageDividerCalc.tsx
│   │   ├── ... (16 calculator components)
│   │   └── FreqPeriodCalc.tsx
│   ├── layout/
│   │   ├── Header.tsx      # Navigation with categories and theme toggle
│   │   ├── Footer.tsx      # SEO footer with internal links
│   │   └── ThemeProvider.tsx
│   ├── navigation/
│   │   ├── CalculatorCommandPalette.tsx # Accessible global finder
│   │   └── CalculatorLibrary.tsx        # Search, disciplines, favourites, and recents
│   └── ui/
│       ├── CalcInput.tsx   # Reusable number input with label/unit
│       ├── CalcSelect.tsx  # Reusable select dropdown
│       ├── CalculatorCard.tsx  # Calculator listing card
│       ├── CopyButton.tsx
│       ├── ShareButton.tsx
│       └── FavoriteButton.tsx
├── data/
│   ├── calculators.ts      # All calculator configs, FAQs, formulas
│   ├── categories.ts       # Category definitions
│   ├── disciplineCalculators.ts  # Mechanical / civil / thermofluids / materials tools
│   └── professionalCalculators.ts
├── lib/
│   ├── adConfig.ts         # Environment-based ad provider configuration
│   ├── calculatorActivity.ts # Safe local favourites/recent state
│   ├── calculatorSearch.ts # Ranked, symbol-aware search
│   ├── disciplineCalculations.ts # SI formula kernels for the new bays
│   └── site.ts             # Canonical site URL helpers
└── types/
    └── index.ts            # TypeScript types
```

## Adding a New Calculator

1. **Add config** in `src/data/calculators.ts`:

```typescript
{
  meta: {
    slug: 'your-calculator-slug',
    title: 'SEO Optimized Title – Keywords Here',
    shortTitle: 'Short Name',
    description: 'SEO description with target keywords...',
    category: 'electrical',
    icon: '⚡',
    keywords: ['keyword1', 'keyword2'],
  },
  formula: 'Y = f(x)',
  formulaExplanation: 'Detailed explanation...',
  exampleUsage: 'Worked example...',
  faqs: [{ question: '...', answer: '...' }],
  relatedSlugs: ['ohms-law-calculator'],
}
```

2. **Create component** in `src/components/calculators/YourCalc.tsx`:

```typescript
"use client";
import { useState } from "react";
import CalcInput from "@/components/ui/CalcInput";

export default function YourCalc({
  onResult,
}: {
  onResult: (r: string) => void;
}) {
  // ... calculator logic
}
```

3. **Register** in `src/app/[slug]/CalculatorPageClient.tsx`:

```typescript
const YourCalc = dynamic(
  () => import("@/components/calculators/YourCalc"),
  { loading: CalculatorLoading },
);

const CALCULATOR_RENDERERS = {
  // ...existing
  "your-calculator-slug": (onResult) => <YourCalc onResult={onResult} />,
};
```

That's it! The page, routing, SEO metadata, sitemap entry, and footer link are all automatic.

## Enabling Ads

Set these in Vercel or `.env.local`:

```bash
NEXT_PUBLIC_AD_ENABLED=true
NEXT_PUBLIC_AD_PROVIDER=adsense
NEXT_PUBLIC_ADSENSE_PUBLISHER_ID=ca-pub-YOUR_REAL_ID
NEXT_PUBLIC_ADSENSE_BANNER_SLOT=YOUR_SLOT_ID
NEXT_PUBLIC_ADSENSE_SIDEBAR_SLOT=YOUR_SLOT_ID
NEXT_PUBLIC_ADSENSE_IN_CONTENT_SLOT=YOUR_SLOT_ID
NEXT_PUBLIC_ADSENSE_FOOTER_SLOT=YOUR_SLOT_ID
NEXT_PUBLIC_ADSENSE_BETWEEN_CARDS_SLOT=YOUR_SLOT_ID
```

Ads stay hidden until the required provider IDs are present. In development, ad placeholders are shown by default; set `NEXT_PUBLIC_AD_PLACEHOLDERS=false` to hide them.

## Enabling Stripe Checkout

Step by step (do this in [dashboard.stripe.com](https://dashboard.stripe.com) — start in **Test mode**, repeat in Live mode when ready):

1. **Get your secret key**: Developers → API keys → copy the **Secret key** (`sk_test_...` / `sk_live_...`).
2. **Create the product**: Product catalogue → Add product (e.g. "Support Engineering Calculator Hub") with a one-off price. Copy the **Price ID** (`price_...`).
3. **Create the webhook**: Developers → Webhooks → Add endpoint:
   - URL: `https://YOUR_DOMAIN/api/stripe/webhook`
   - Events: `checkout.session.completed`
   - Copy the **Signing secret** (`whsec_...`).
4. **Set the environment variables** (Vercel → Project → Settings → Environment Variables, or `.env.local` for local dev):

```bash
NEXT_PUBLIC_STRIPE_ENABLED=true
STRIPE_SECRET_KEY=sk_live_...
STRIPE_PRICE_ID=price_...
STRIPE_WEBHOOK_SECRET=whsec_...
```

5. Redeploy. The Support button appears, checkout opens on Stripe's hosted page (card details never touch this app), the success page **verifies the session server-side**, and the webhook records completed payments in Supabase (when configured, below).

The support button is hidden unless `NEXT_PUBLIC_STRIPE_ENABLED=true`. Checkout creation still fails safely unless both `STRIPE_SECRET_KEY` and `STRIPE_PRICE_ID` are configured. The checkout endpoint is rate-limited and origin-checked.

## Connecting Supabase

A Supabase project (`engineering-calculator-hub`, region `us-east-1`) backs the server-side product data:

- `donations` — written by the Stripe webhook (session ID, amount, currency, status)
- `feedback` — written by the `/feedback` form (message + optional email)
- `profiles` — account and Stripe subscription state
- `stripe_events` — durable, idempotent processing state for verified Stripe webhook deliveries
- `workspace_documents` — the latest validated Pro cloud-workspace document for each user

Tables have **row-level security enabled with revoked client grants**, so private application data is inaccessible with the public key — access goes through authenticated server API routes using a server-only Supabase secret key.

The complete commercial schema is versioned in:

```text
supabase/migrations/20260610045146_create_donations_and_feedback.sql
supabase/migrations/20260610055658_create_profiles_for_saas.sql
supabase/migrations/20260803215710_engineering_calculator_workspace_documents.sql
supabase/migrations/20260803215715_engineering_calculator_commercial_backend_hardening.sql
supabase/migrations/20260803215720_engineering_calculator_stripe_event_inbox.sql
supabase/migrations/20260803220020_validate_commercial_schema.sql
supabase/migrations/20260810001350_harden_default_privileges.sql
```

Apply all migrations to the linked project before enabling accounts, billing, feedback, or Pro cloud sync. The migrations version the account/payment/feedback tables, durable Stripe event inbox, database constraints, indexes, auth-profile trigger, forced RLS, and least-privilege grants. The browser can only sync through the authenticated, subscription-and-price-checked `/api/workspace` route.

`supabase/config.toml` pins the local database to PostgreSQL 17, matching the hosted project. With Docker running, use `supabase start` and `supabase db reset` to replay the complete history before pushing a new migration. Default privileges fail closed: every future public table or sequence needs an explicit reviewed grant, as does every function created by the `postgres` migration owner.

Supabase projects using the newer Data API defaults may not expose newly created public tables automatically. After applying the migrations, verify that the server-side service role can access `public.stripe_events` through the Data API. Do not grant `anon` or `authenticated` access; the inbox must remain service-role-only.

Apply `20260803215720_engineering_calculator_stripe_event_inbox.sql` before deploying the matching application code. The updated webhook and subscription-status route require the new inbox and cancellation columns; deploying code first intentionally fails closed with retryable backend errors.

To connect a deployment:

1. Open the Supabase Dashboard → project **engineering-calculator-hub** → Settings → API Keys.
2. Copy the **Project URL** and create a separate **secret** (`sb_secret_...`) key for this backend.
3. Set them as environment variables (server-only — never `NEXT_PUBLIC_`):

```bash
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_SECRET_KEY=sb_secret_...
```

The legacy JWT-based `SUPABASE_SERVICE_ROLE_KEY` remains supported during migration. Never set either server key in a `NEXT_PUBLIC_` variable. Opaque `sb_secret_...` keys are sent only in the `apikey` header; the legacy JWT is also sent as bearer authorization for backward compatibility.

Without these variables the free calculators and local workspace still work. The feedback form reports "not configured", cloud sync stays unavailable, and signed Stripe webhooks return a retryable 503 rather than silently losing payment or entitlement data.

## Turning it into a SaaS (accounts + Pro subscriptions)

The SaaS plumbing is built in and switches on with configuration — no code changes needed:

- **Accounts**: passwordless **magic-link sign-in** via Supabase Auth (`/account`). A locked
  database trigger creates the `profiles` row; private profile and workspace data are read only
  through server routes after token verification.
- **Pro subscription**: `/api/billing/subscribe` creates a Stripe Checkout session in
  `subscription` mode; the webhook durably records each event, retrieves current Stripe state,
  and keeps `profiles.subscription_status` and cancellation state in sync;
  `/api/billing/portal` opens the Stripe Billing Portal for self-serve cancel/upgrade.
- **Entitlements**: Pro requires an active/trialing subscription on the exact configured
  `STRIPE_PRO_PRICE_ID`; another Stripe product cannot accidentally grant access.
- **Gating**: mark any calculator with `pro: true` in `src/data/calculators.ts` and it renders
  behind a sign-in/upgrade gate (verified server-side via `/api/me/subscription`). Until you mark
  one, nothing is paywalled. Note: calculators run client-side, so the gate is a product
  boundary, not a hard security boundary — keep genuinely secret logic server-side.

Setup:

1. **Stripe**: create an active **US$9 monthly recurring** price → set `STRIPE_PRO_PRICE_ID`.
   Checkout fails closed if that price's amount, currency, or interval differs from the offer shown
   on the pricing page, preventing an accidental advertising/checkout mismatch.
   Add `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `customer.subscription.paused`, and
   `customer.subscription.resumed` to your webhook endpoint's events (alongside
   `checkout.session.completed`). Enable the **Billing Portal**
   (Settings → Billing → Customer portal).
2. **Supabase Auth**: Dashboard → Authentication → URL Configuration → set the Site URL to your
   production domain and add it (plus `http://localhost:3000`) to Redirect URLs. The default
   Supabase email service is fine to start (rate-limited); add custom SMTP for volume.
3. **Environment variables**: the two `NEXT_PUBLIC_SUPABASE_*` values above plus
   `SUPABASE_SECRET_KEY` (or legacy `SUPABASE_SERVICE_ROLE_KEY`), `STRIPE_SECRET_KEY`,
   `STRIPE_PRO_PRICE_ID`,
   `STRIPE_WEBHOOK_SECRET`.

Everything degrades gracefully: with no configuration, `/account` explains accounts are off and
Pro-gated calculators stay open.

For the production threat model, Vercel Firewall rule, secret-rotation procedure, backup plan,
incident response, and paid-launch checklist, read [`SECURITY.md`](SECURITY.md).

## Deployment

Recommended: **Vercel**.

```bash
npm install
npm run check
npx vercel --prod
```

Required production environment variables:

```bash
NEXT_PUBLIC_SITE_URL=https://engineeringcalculatorhub.com
```

Add the ad and Stripe variables above when those services are ready. The project includes `vercel.json` so Vercel uses `npm install`, `npm run build`, and the Next.js framework preset.

## SEO Checklist

- [x] Unique title & description per page
- [x] JSON-LD structured data (WebApplication, FAQ, Breadcrumb)
- [x] Auto-generated sitemap.xml
- [x] Auto-generated robots.txt
- [x] Canonical URLs
- [x] Open Graph & Twitter Card meta
- [x] Internal linking (related calculators, footer)
- [x] Clean URL structure
- [x] Mobile responsive
- [x] Fast loading (static generation)
- [ ] Submit sitemap to Google Search Console
- [ ] Set up Google Analytics
- [ ] Build backlinks

## License

MIT

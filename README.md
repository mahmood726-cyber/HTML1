# Effect-Size Converter &amp; Harmonizer

A single-file, fully offline tool that takes **one** effect estimate with its
confidence interval and returns the **whole family** — odds ratio, risk ratio,
hazard ratio, risk difference, NNT, standardised mean difference, Hedges *g*,
correlation *r*, and Fisher *z* — each with a correctly propagated CI.

**Live app:** open `index.html` (or the GitHub Pages link). No build step, no
network, no dependencies.

## Why this exists

Cross-walking effect sizes is where silent errors creep into evidence
synthesis. This tool bakes the correct constants and scale-handling in so the
numbers are reproducible:

| Conversion | Rule used here | Common mistake it avoids |
|---|---|---|
| logOR → SMD | `d = logOR · √3/π = logOR · 0.5513` (Chinn 2000) | using `√(3/π)` |
| SMD → Hedges *g* | `J = 1 − 3/(4·df − 1)`, `df = n₁+n₂−2` | omitting the small-sample correction |
| *r* → Fisher *z* | `z = atanh(r)`, `Var(z) = 1/(n−3)` exact | using `1/(n−2)` |
| OR ↔ RR | requires baseline risk `p₀`; `RR = OR/(1−p₀+p₀·OR)` | converting without `p₀` |
| any ratio | handled on the **log** scale, back-transformed last | building CIs on the natural scale |
| HR → SMD | **refused** | emitting a plausible-but-invalid number |

All confidence intervals are rebuilt on each measure's analysis scale using the
inverse-normal quantile for the chosen level (95 / 90 / 99%).

## Layout

```
index.html     single-file UI (loads engine.js + chartkit.js)
engine.js      pure conversion engine — runs in Node and the browser
tests.js       Node test harness, 28 assertions vs reference values
chartkit.js    vendored e156 chart-kit (offline SVG forest), MIT
```

## Tests

```
node tests.js
# 28 passed, 0 failed
```

Reference values are derived from standard formulae (Borenstein, Hedges,
Higgins &amp; Rothstein 2009; Chinn 2000; Cox &amp; Snell) and checked to
1e-4–1e-6 tolerance, including round-trips (OR→SMD→OR, *r*→z→*r*).

## Reuse vs net-new

- **Reused:** the e156 `chartkit.js` SVG forest primitive (`renderForest`),
  vendored verbatim and offline.
- **Net-new:** the entire conversion engine, CI propagation, and UI. No
  existing repo in the portfolio provides a standalone effect-size cross-walk.

## Caveats

A conversion is only as good as its assumptions (constant baseline risk for
OR↔RR, normal-approximation CIs, point-biserial *r*). Always verify against the
primary analysis before reporting. MIT licensed.

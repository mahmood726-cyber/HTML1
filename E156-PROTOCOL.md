# E156-PROTOCOL — Effect-Size Converter &amp; Harmonizer

- **Project:** html1-effectsize (GitHub repo `HTML1`)
- **Built:** 2026-06-04
- **Type:** single-file offline browser tool + Node-testable engine
- **Dashboard:** GitHub Pages (`index.html`)

## Recon

No portfolio match for "effect-size conversion / harmonizer" — the local
manifest (`restart-manifest.json`, sample index) returned no hit, and the live
repo list (15+ NMA/pairwise/DTA/IPD apps) contains no standalone effect-size
cross-walk. This fills a genuine gap rather than duplicating an existing tool.

- **Reused:** `chartkit.js` (e156 chart-kit, `renderForest`), vendored verbatim.
- **Net-new:** conversion engine, CI propagation, UI.

## Body (E156 draft — CURRENT BODY)

Effect-size cross-walks (odds ratio to standardised mean difference, risk ratio
to risk difference, correlation to Fisher *z*) are a recurring source of silent
error in evidence synthesis when the wrong constant or scale is used. This tool
takes a single estimate with its confidence interval and returns the full
family, each CI propagated on its own analysis scale. The engine applies
`√3/π = 0.5513` for logOR→SMD (not the frequently-miswritten √(3/π)), the Hedges
small-sample correction `J = 1 − 3/(4·df−1)`, exact Fisher-*z* variance
`1/(n−3)`, and handles all ratio measures on the log scale with back-transform
last. Against reference formulae it reproduces 28/28 checked values to
1e-4–1e-6, including OR→SMD→OR and *r*→z→*r* round-trips. Hazard ratios are
reported alone because HR→SMD is not generally valid, and the tool refuses the
conversion rather than emitting a plausible-but-wrong figure. The result is a
reproducible, fully offline harmoniser that makes the conversion assumptions
explicit at the point of use. It is a convenience and checking aid, not a
substitute for re-deriving the target measure from primary data.

SUBMITTED: [ ]

/* Node test harness for the effect-size engine.
 * Reference values are derived from standard formulae (Borenstein et al. 2009,
 * Chinn 2000, Cox & Snell). Run:  node tests.js
 */
var E = require('./engine.js');
var pass = 0, fail = 0;
function approx(name, got, want, tol) {
  tol = tol == null ? 1e-4 : tol;
  if (got == null || !isFinite(got)) { console.log('FAIL ' + name + ': got ' + got); fail++; return; }
  if (Math.abs(got - want) <= tol) { pass++; }
  else { console.log('FAIL ' + name + ': got ' + got.toFixed(6) + ' want ' + want + ' (tol ' + tol + ')'); fail++; }
}
function ok(name, cond) { if (cond) pass++; else { console.log('FAIL ' + name); fail++; } }

// --- constants -------------------------------------------------------------
approx('sqrt3/pi constant', E.constants.SQRT3_OVER_PI, 0.5513289, 1e-6);
approx('pi/sqrt3 constant', E.constants.PI_OVER_SQRT3, 1.8137994, 1e-6);

// --- qnorm / zCrit ---------------------------------------------------------
approx('qnorm(0.975)', E.qnorm(0.975), 1.959964, 1e-5);
approx('qnorm(0.5)', E.qnorm(0.5), 0, 1e-6);
approx('zCrit(0.95)', E.zCrit(0.95), 1.959964, 1e-5);
approx('zCrit(0.90)', E.zCrit(0.90), 1.644854, 1e-5);

// --- core bridges ----------------------------------------------------------
approx('logOR=1 -> d=0.5513', E.logOR_to_d(1, null).mean, 0.5513289, 1e-6);
approx('d=0.5 -> logOR=0.9069', E.d_to_logOR(0.5, null).mean, 0.5 * 1.8137994, 1e-6);
// Hedges g: d=0.8, n1=n2=50 -> df=98, J=1-3/391
approx('Hedges J (df=98)', E.d_to_g(0.8, 0.1, 50, 50).J, 1 - 3 / 391, 1e-9);
approx('Hedges g (d=0.8,n=50/50)', E.d_to_g(0.8, 0.1, 50, 50).mean, 0.8 * (1 - 3 / 391), 1e-6);
// d -> r equal groups (a=4): r = d/sqrt(d^2+4)
approx('d=0.5 -> r (equal grp)', E.d_to_r(0.5, null, 50, 50).mean, 0.5 / Math.sqrt(0.25 + 4), 1e-6);
// r -> Fisher z: r=0.5 -> 0.549306
approx('r=0.5 -> Fisher z', E.r_to_z(0.5, null).mean, 0.5493061, 1e-6);
approx('Fisher z inverse round-trip', E.z_to_r(E.r_to_z(0.3, null).mean, null).mean, 0.3, 1e-9);
approx('fisherSE(n=28)', E.fisherSE(28), 1 / 5, 1e-9);

// --- risk-scale ------------------------------------------------------------
// OR=2, p0=0.1 -> RR = 2/(1-0.1+0.1*2)=2/1.1=1.81818
approx('OR=2,p0=0.1 -> RR', E.OR_to_RR(2, 0.1), 2 / 1.1, 1e-9);
approx('RR->OR round-trip', E.RR_to_OR(E.OR_to_RR(2, 0.1), 0.1), 2, 1e-9);

// --- end-to-end harmonize: OR input ---------------------------------------
var h = E.harmonize({ measure: 'OR', est: 2.0, lo: 1.5, hi: 2.667, conf: 0.95, n1: 100, n2: 100, p0: 0.2 });
approx('harmonize OR.est', h.ratios.OR.est, 2.0, 1e-6);
approx('harmonize OR->SMD', h.smd.SMD.est, Math.log(2) * 0.5513289, 1e-4);
ok('harmonize OR has RR (p0 given)', h.ratios.RR != null && isFinite(h.ratios.RR.est));
ok('harmonize OR has NNT (p0 given)', h.risk.NNT != null && isFinite(h.risk.NNT));
ok('harmonize OR->g present (n given)', h.smd.g != null);
// CI must be ordered and bracket the estimate
ok('OR CI ordered', h.ratios.OR.lo < h.ratios.OR.est && h.ratios.OR.est < h.ratios.OR.hi);
ok('SMD CI ordered', h.smd.SMD.lo < h.smd.SMD.est && h.smd.SMD.est < h.smd.SMD.hi);

// --- harmonize: SMD input round-trips back to OR --------------------------
var hs = E.harmonize({ measure: 'SMD', est: 0.5, lo: 0.3, hi: 0.7, conf: 0.95, n1: 60, n2: 60 });
approx('SMD->OR.est', hs.ratios.OR.est, Math.exp(0.5 * 1.8137994), 1e-3);
approx('SMD->Fisher z derivable', isFinite(hs.smd.fisherz.est) ? 1 : 0, 1, 0);

// --- HR is refused for cross-family ---------------------------------------
var hr = E.harmonize({ measure: 'HR', est: 0.75, lo: 0.6, hi: 0.94, conf: 0.95 });
ok('HR emits its own ratio', hr.ratios.HR != null && Math.abs(hr.ratios.HR.est - 0.75) < 1e-9);
ok('HR does NOT fabricate SMD', hr.smd.SMD == null);
ok('HR warns about non-conversion', hr.warnings.some(function (w) { return /HR/.test(w); }));

// --- summary ---------------------------------------------------------------
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail === 0 ? 0 : 1);

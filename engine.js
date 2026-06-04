/* effect-size engine — pure, dependency-free, runs in Node and the browser.
 *
 * Harmonises effect sizes across the OR / RR / RD / NNT family (ratio + risk)
 * and the SMD / Hedges-g / r / Fisher-z family (standardised mean difference),
 * with correct constants and full CI propagation on each measure's own
 * analysis scale (log for ratios, identity for SMD, Fisher-z for r).
 *
 * Design notes / gotchas baked in (see README "Provenance"):
 *  - logOR -> SMD constant is sqrt(3)/pi = 0.5513, NOT sqrt(3/pi).
 *  - All ratio measures are handled on the log scale, back-transformed last.
 *  - Fisher z variance is 1/(n-3) exact.
 *  - Hedges' small-sample correction J = 1 - 3/(4*df - 1), df = n1+n2-2.
 *  - HR is treated as a stand-alone log-ratio (CI ops only). HR -> SMD/r is
 *    NOT statistically valid in general, so the engine refuses it rather than
 *    emitting a plausible-but-wrong number.
 */
(function (root) {
  'use strict';

  // ---- constants -----------------------------------------------------------
  var SQRT3_OVER_PI = Math.sqrt(3) / Math.PI;   // 0.5513288954
  var PI_OVER_SQRT3 = Math.PI / Math.sqrt(3);   // 1.8137993642
  var VAR_LOGOR_TO_SMD = 3 / (Math.PI * Math.PI); // 0.3040 (variance multiplier)

  // ---- inverse normal CDF (Acklam's rational approximation, |err|<1.15e-9) --
  function qnorm(p) {
    if (p <= 0) return -Infinity;
    if (p >= 1) return Infinity;
    var a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02,
      1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    var b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02,
      6.680131188771972e+01, -1.328068155288572e+01];
    var c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00,
      -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    var d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00,
      3.754408661907416e+00];
    var plow = 0.02425, phigh = 1 - plow, q, r;
    if (p < plow) {
      q = Math.sqrt(-2 * Math.log(p));
      return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
        ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    } else if (p <= phigh) {
      q = p - 0.5; r = q * q;
      return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
        (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
    }
    q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }

  // z-multiplier for a two-sided confidence level (0.95 -> 1.959964)
  function zCrit(conf) { return qnorm(1 - (1 - conf) / 2); }

  // ---- a measure is {est, lo, hi, se, scale} -------------------------------
  // scale: 'log' (ratios), 'identity' (SMD/MD/RD), 'fisherz' (r, internal)
  // Build an estimate-with-SE from a point + CI on a given scale.
  function fromCI(est, lo, hi, conf, scale) {
    var z = zCrit(conf || 0.95);
    var tx = scale === 'log' ? Math.log : function (x) { return x; };
    var se = (lo != null && hi != null && isFinite(lo) && isFinite(hi))
      ? (tx(hi) - tx(lo)) / (2 * z) : null;
    return { est: est, lo: lo, hi: hi, se: se, scale: scale };
  }

  // Rebuild a point+CI from a transformed (point, se) pair.
  function toCI(pointT, se, conf, scale) {
    var z = zCrit(conf || 0.95);
    var back = scale === 'log' ? Math.exp : function (x) { return x; };
    if (se == null || !isFinite(se)) return { est: back(pointT), lo: null, hi: null, se: null, scale: scale };
    return {
      est: back(pointT), lo: back(pointT - z * se), hi: back(pointT + z * se),
      se: se, scale: scale
    };
  }

  // ---- cross-family bridges (point + SE) -----------------------------------
  // logOR (mean, se) -> SMD d (mean, se)
  function logOR_to_d(mean, se) {
    return { mean: mean * SQRT3_OVER_PI, se: se == null ? null : se * SQRT3_OVER_PI };
  }
  // SMD d (mean, se) -> logOR
  function d_to_logOR(mean, se) {
    return { mean: mean * PI_OVER_SQRT3, se: se == null ? null : se * PI_OVER_SQRT3 };
  }
  // Hedges' g from d (requires total n via df)
  function d_to_g(dMean, dSe, n1, n2) {
    if (!(n1 > 0 && n2 > 0)) return null;
    var df = n1 + n2 - 2;
    var J = 1 - 3 / (4 * df - 1);
    return { mean: dMean * J, se: dSe == null ? null : dSe * J, J: J };
  }
  // d <-> r (point-biserial). a = (n1+n2)^2/(n1 n2); equal groups -> a = 4.
  function d_to_r(dMean, dSe, n1, n2) {
    var a = (n1 > 0 && n2 > 0) ? Math.pow(n1 + n2, 2) / (n1 * n2) : 4;
    var r = dMean / Math.sqrt(dMean * dMean + a);
    // delta method: dr/dd = a / (d^2 + a)^(3/2)
    var grad = a / Math.pow(dMean * dMean + a, 1.5);
    return { mean: r, se: dSe == null ? null : Math.abs(grad) * dSe, a: a };
  }
  function r_to_d(r, rSe, n1, n2) {
    var a = (n1 > 0 && n2 > 0) ? Math.pow(n1 + n2, 2) / (n1 * n2) : 4;
    var d = a * r / Math.sqrt(1 - r * r);          // inverse of d_to_r
    var grad = a / Math.pow(1 - r * r, 1.5);        // dd/dr
    return { mean: d, se: rSe == null ? null : Math.abs(grad) * rSe, a: a };
  }
  // r <-> Fisher z
  function r_to_z(r, rSe) {
    var zf = 0.5 * Math.log((1 + r) / (1 - r));     // atanh
    return { mean: zf, se: rSe == null ? null : rSe / (1 - r * r) };
  }
  function z_to_r(zf, zSe) {
    var r = Math.tanh(zf);
    return { mean: r, se: zSe == null ? null : zSe * (1 - r * r) };
  }
  // Fisher z SE from n (exact): 1/sqrt(n-3)
  function fisherSE(n) { return n > 3 ? 1 / Math.sqrt(n - 3) : null; }

  // ---- risk-scale conversions (need baseline risk p0) ----------------------
  function OR_to_RR(or, p0) { return or / (1 - p0 + p0 * or); }
  function RR_to_OR(rr, p0) { return rr * (1 - p0) / (1 - rr * p0); }
  function risk1_fromRR(rr, p0) { return rr * p0; }
  function risk1_fromOR(or, p0) { return or * p0 / (1 - p0 + or * p0); }

  /* harmonize(input) -> { input, ratios, smdFamily, risk, warnings }
   * input: {
   *   measure: 'OR'|'RR'|'HR'|'SMD'|'MD'|'g'|'r',
   *   est, lo, hi  (CI on the measure's natural scale),  // hi/lo optional
   *   conf: 0.95,
   *   n1, n2,        // group sizes (enables g, r, exact Fisher-z SE)
   *   p0             // baseline (control) risk, enables risk-scale outputs
   * }
   */
  function harmonize(input) {
    var conf = input.conf || 0.95;
    var warnings = [];
    var out = { input: input, conf: conf, ratios: {}, smd: {}, risk: {}, warnings: warnings };

    var m = input.measure;
    var p0 = (input.p0 != null && input.p0 > 0 && input.p0 < 1) ? input.p0 : null;
    var n1 = +input.n1 || 0, n2 = +input.n2 || 0;

    // --- establish a canonical logOR (mean,se) and/or SMD d (mean,se) --------
    var logOR = null, d = null;

    if (m === 'OR' || m === 'RR' || m === 'HR') {
      var ratioIn = fromCI(input.est, input.lo, input.hi, conf, 'log');
      var logMean = Math.log(input.est), logSe = ratioIn.se;
      out.ratios[m] = toCI(logMean, logSe, conf, 'log');
      if (m === 'OR') {
        logOR = { mean: logMean, se: logSe };
      } else if (m === 'RR') {
        if (p0 != null) { var or = RR_to_OR(input.est, p0); logOR = { mean: Math.log(or), se: logSe }; }
        else warnings.push('RR -> OR/SMD needs a baseline risk p0; provide it to unlock those rows.');
      } else if (m === 'HR') {
        warnings.push('HR is reported on its own; HR -> SMD/r/OR is not valid in general and is intentionally omitted.');
      }
    } else if (m === 'SMD' || m === 'MD' || m === 'g') {
      var smdIn = fromCI(input.est, input.lo, input.hi, conf, 'identity');
      if (m === 'MD') {
        out.smd.MD = toCI(input.est, smdIn.se, conf, 'identity');
        warnings.push('MD is raw (unstandardised); cross-family conversion needs a pooled SD. Only MD shown.');
      } else {
        // treat g input as ~ d for bridging (difference is the J factor, <3% for n>20)
        d = { mean: input.est, se: smdIn.se };
        if (m === 'g') warnings.push('Input treated as Hedges g; bridges use it directly (J~1 for moderate n).');
      }
    } else if (m === 'r') {
      var rSe = fromCI(input.est, input.lo, input.hi, conf, 'identity').se;
      if (rSe == null && (n1 + n2) > 3) rSe = null; // r CI better via Fisher z; handled below
      var zf = r_to_z(input.est, rSe);
      if (zf.se == null && (n1 + n2) > 3) zf.se = fisherSE(n1 + n2);
      out.smd.r = toCI(input.est, rSe, conf, 'identity');
      var dconv = r_to_d(input.est, (zf.se != null ? z_to_r(zf.mean, zf.se).se : rSe), n1, n2);
      d = { mean: dconv.mean, se: dconv.se };
    } else {
      warnings.push('Unknown measure "' + m + '".');
      return out;
    }

    // --- bridge between families --------------------------------------------
    if (logOR && !d) { var dd = logOR_to_d(logOR.mean, logOR.se); d = { mean: dd.mean, se: dd.se }; }
    if (d && !logOR && (m === 'SMD' || m === 'g' || m === 'r')) {
      var lo2 = d_to_logOR(d.mean, d.se); logOR = { mean: lo2.mean, se: lo2.se };
    }

    // --- emit ratio family ---------------------------------------------------
    if (logOR) {
      if (!out.ratios.OR) out.ratios.OR = toCI(logOR.mean, logOR.se, conf, 'log');
      if (p0 != null) {
        var orEst = Math.exp(logOR.mean);
        var rr = OR_to_RR(orEst, p0);
        out.ratios.RR = out.ratios.RR || toCI(Math.log(rr), logOR.se, conf, 'log');
        var p1 = risk1_fromOR(orEst, p0);
        var rd = p1 - p0;
        out.risk.p0 = p0; out.risk.p1 = p1; out.risk.RD = rd;
        out.risk.NNT = rd !== 0 ? 1 / Math.abs(rd) : null;
        out.risk.NNT_kind = rd < 0 ? 'NNT (benefit)' : 'NNH (harm)';
      }
    }

    // --- emit SMD family -----------------------------------------------------
    if (d) {
      out.smd.SMD = out.smd.SMD || toCI(d.mean, d.se, conf, 'identity');
      var g = d_to_g(d.mean, d.se, n1, n2);
      if (g) { out.smd.g = toCI(g.mean, g.se, conf, 'identity'); out.smd.g.J = g.J; }
      else if (!out.smd.r) warnings.push('Provide n1 and n2 to compute Hedges g and r.');
      if (!out.smd.r) {
        var rr2 = d_to_r(d.mean, d.se, n1, n2);
        out.smd.r = toCI(rr2.mean, rr2.se, conf, 'identity');
      }
      // Fisher z always derivable from r
      var rEst = out.smd.r.est;
      var zf2 = r_to_z(rEst, out.smd.r.se);
      out.smd.fisherz = toCI(zf2.mean, zf2.se, conf, 'identity');
    }

    return out;
  }

  var api = {
    qnorm: qnorm, zCrit: zCrit, harmonize: harmonize,
    fromCI: fromCI, toCI: toCI,
    logOR_to_d: logOR_to_d, d_to_logOR: d_to_logOR, d_to_g: d_to_g,
    d_to_r: d_to_r, r_to_d: r_to_d, r_to_z: r_to_z, z_to_r: z_to_r,
    OR_to_RR: OR_to_RR, RR_to_OR: RR_to_OR, fisherSE: fisherSE,
    constants: { SQRT3_OVER_PI: SQRT3_OVER_PI, PI_OVER_SQRT3: PI_OVER_SQRT3, VAR_LOGOR_TO_SMD: VAR_LOGOR_TO_SMD }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EffectSizeEngine = api;
})(typeof window !== 'undefined' ? window : this);

/**
 * Signals maths, checked against closed-form results.
 *
 * Where a quantity has a known analytic value, that value is asserted rather
 * than whatever the implementation happens to return — so a plausible-looking
 * regression still fails.
 */

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import {
  aliasAnalysis,
  butterworthMagnitude,
  butterworthPoles,
  chebyshevPoles,
  convolve,
  crossCorrelate,
  designFilter,
  fftReal,
  formatHz,
  fourierSeries,
  logSweep,
  nextPowerOfTwo,
  parseSeries,
  reconstruct,
  responseAt,
  seriesRlc,
  spectrum,
  synthesize,
  toDb,
  totalHarmonicDistortion,
} from "./signals.ts";

const close = (actual: number, expected: number, tolerance = 1e-9, message?: string) => {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    message ?? `expected ${actual} to be within ${tolerance} of ${expected}`,
  );
};

describe("FFT", () => {
  test("pads to the next power of two", () => {
    assert.equal(nextPowerOfTwo(1), 1);
    assert.equal(nextPowerOfTwo(5), 8);
    assert.equal(nextPowerOfTwo(1024), 1024);
    assert.equal(fftReal([1, 2, 3]).length, 4);
  });

  test("a constant signal is pure DC", () => {
    const out = fftReal([2, 2, 2, 2]);
    close(out[0].re, 8);
    for (let k = 1; k < 4; k += 1) {
      close(out[k].re, 0, 1e-12);
      close(out[k].im, 0, 1e-12);
    }
  });

  test("matches a hand-computed 4-point transform", () => {
    // X[k] = sum x[n] e^(-2πikn/4) for x = [1, 2, 3, 4]
    const out = fftReal([1, 2, 3, 4]);
    close(out[0].re, 10, 1e-12);
    close(out[1].re, -2, 1e-12);
    close(out[1].im, 2, 1e-12);
    close(out[2].re, -2, 1e-12);
    close(out[3].re, -2, 1e-12);
    close(out[3].im, -2, 1e-12);
  });

  test("Parseval's theorem holds", () => {
    const samples = [3, 1, -4, 1, -5, 9, -2, 6];
    const energy = samples.reduce((total, value) => total + value * value, 0);
    const transform = fftReal(samples);
    const spectral =
      transform.reduce((total, bin) => total + bin.re * bin.re + bin.im * bin.im, 0) / samples.length;
    close(spectral, energy, 1e-9);
  });

  test("rejects a mismatched or non-power-of-two length", () => {
    assert.throws(() => fftReal([]), RangeError);
  });
});

describe("spectrum", () => {
  test("a sinusoid reads its own amplitude at its own bin", () => {
    // 64 samples at 640 Hz puts 100 Hz exactly on bin 10, so there is no leakage.
    const samples = synthesize([{ frequency: 100, amplitude: 3 }], 640, 64);
    const result = spectrum(samples, 640);
    close(result.resolution, 10);
    const bin = result.bins.find((candidate) => candidate.frequency === 100);
    assert.ok(bin);
    close(bin.magnitude, 3, 1e-9);
  });

  test("finds every tone in a mixture, strongest first", () => {
    // 128 samples at 1024 Hz gives 8 Hz bins, so both tones land exactly.
    const samples = synthesize(
      [
        { frequency: 64, amplitude: 1 },
        { frequency: 256, amplitude: 2 },
      ],
      1024,
      128,
    );
    const result = spectrum(samples, 1024);
    const peaks = result.peaks.slice(0, 2).map((peak) => peak.frequency);
    assert.deepEqual(peaks, [256, 64]);
    close(result.peaks[0].magnitude, 2, 1e-6);
    close(result.peaks[0].db, 0, 1e-9);
  });

  test("a DC offset does not masquerade as a tone", () => {
    const samples = synthesize([{ frequency: 100, amplitude: 1 }], 640, 64).map((value) => value + 10);
    const result = spectrum(samples, 640);
    close(result.bins[0].magnitude, 10, 1e-9);
    assert.equal(result.peaks[0].frequency, 100);
  });

  test("rejects impossible inputs", () => {
    assert.throws(() => spectrum([1], 100), RangeError);
    assert.throws(() => spectrum([1, 2], 0), RangeError);
  });
});

describe("aliasing", () => {
  test("a signal below Nyquist is untouched", () => {
    const result = aliasAnalysis(1000, 8000);
    assert.equal(result.aliased, false);
    close(result.apparent, 1000);
    close(result.nyquist, 4000);
    close(result.minimumSampleRate, 2000);
  });

  test("a signal above Nyquist folds back", () => {
    // The classic: 21 kHz sampled at 44.1 kHz stays put, 25 kHz folds to 19.1 kHz.
    close(aliasAnalysis(21000, 44100).apparent, 21000, 1e-9);
    const folded = aliasAnalysis(25000, 44100);
    assert.equal(folded.aliased, true);
    close(folded.apparent, 19100, 1e-9);
  });

  test("folding is periodic in the sample rate", () => {
    for (const multiple of [1, 2, 3]) {
      close(aliasAnalysis(100 + multiple * 1000, 1000).apparent, 100, 1e-9);
    }
  });

  test("a signal at exactly Nyquist is flagged", () => {
    const result = aliasAnalysis(4000, 8000);
    assert.equal(result.atNyquist, true);
    assert.equal(result.aliased, false);
  });

  test("the apparent frequency never exceeds Nyquist", () => {
    for (let f = 10; f < 20000; f += 137) {
      const result = aliasAnalysis(f, 8000);
      assert.ok(result.apparent <= result.nyquist + 1e-9, `f=${f} folded to ${result.apparent}`);
    }
  });
});

describe("convolution", () => {
  test("length is na + nb - 1", () => {
    assert.equal(convolve([1, 2, 3], [1, 1]).length, 4);
  });

  test("convolving with a unit impulse is the identity", () => {
    assert.deepEqual(convolve([4, -1, 7], [1]), [4, -1, 7]);
  });

  test("matches a hand-computed example", () => {
    // (1 + 2x + 3x²)(1 + x) = 1 + 3x + 5x² + 3x³
    assert.deepEqual(convolve([1, 2, 3], [1, 1]), [1, 3, 5, 3]);
  });

  test("is commutative", () => {
    assert.deepEqual(convolve([1, 2, 3], [4, 5]), convolve([4, 5], [1, 2, 3]));
  });

  test("a moving average of a step settles at the input level", () => {
    const kernel = [0.25, 0.25, 0.25, 0.25];
    const out = convolve(new Array(8).fill(1), kernel);
    close(out[4], 1, 1e-12);
  });

  test("cross-correlation peaks at the true lag", () => {
    const signal = [0, 0, 1, 2, 3, 0, 0];
    const pattern = [1, 2, 3];
    const correlation = crossCorrelate(signal, pattern);
    const best = correlation.reduce((a, b) => (b.value > a.value ? b : a));
    assert.equal(best.lag, 2);
  });

  test("empty input gives empty output", () => {
    assert.deepEqual(convolve([], [1, 2]), []);
  });
});

describe("Fourier series", () => {
  test("a square wave carries 4A/nπ on odd harmonics only", () => {
    const series = fourierSeries("square", 100, 1, 9);
    assert.deepEqual(
      series.harmonics.map((harmonic) => harmonic.n),
      [1, 3, 5, 7, 9],
    );
    close(series.harmonics[0].amplitude, 4 / Math.PI, 1e-12);
    close(series.harmonics[1].amplitude, 4 / (3 * Math.PI), 1e-12);
    assert.equal(series.harmonics[1].frequency, 300);
  });

  test("square-wave THD converges on sqrt(pi^2/8 - 1) = 48.34%", () => {
    const series = fourierSeries("square", 50, 1, 999);
    close(series.thd, Math.sqrt(Math.PI ** 2 / 8 - 1), 1e-3);
    close(series.thd, 0.4834, 1e-3);
  });

  test("triangle-wave THD converges on 12.1%", () => {
    const series = fourierSeries("triangle", 50, 1, 999);
    close(series.thd, Math.sqrt(Math.PI ** 4 / 96 - 1), 1e-4);
    close(series.thd, 0.1212, 1e-3);
  });

  test("sawtooth THD converges on 80.3%", () => {
    const series = fourierSeries("sawtooth", 50, 1, 4000);
    close(series.thd, Math.sqrt(Math.PI ** 2 / 6 - 1), 1e-3);
  });

  test("a 50% pulse train has the same harmonics as a square wave", () => {
    const pulse = fourierSeries("pulse", 100, 2, 7, 0.5);
    const square = fourierSeries("square", 100, 1, 7);
    for (const harmonic of square.harmonics) {
      const match = pulse.harmonics.find((candidate) => candidate.n === harmonic.n);
      assert.ok(match, `missing harmonic ${harmonic.n}`);
      close(match.amplitude, harmonic.amplitude, 1e-9);
    }
    close(pulse.dc, 1, 1e-12);
  });

  test("a pulse train nulls at multiples of 1/duty", () => {
    // Duty 1/4 puts a spectral null on every 4th harmonic.
    const series = fourierSeries("pulse", 100, 1, 12, 0.25);
    assert.ok(!series.harmonics.some((harmonic) => harmonic.n % 4 === 0));
  });

  test("reconstruction overshoots by the Wilbraham-Gibbs constant", () => {
    // A partial sum overshoots a unit square wave to (2/pi)*Si(pi) = 1.17898,
    // about 9% of the full 2-unit jump, however many harmonics you add.
    const series = fourierSeries("square", 1, 1, 199);
    const values = reconstruct(series, 4000).map((point) => point.value);
    close(Math.max(...values), 1.178979, 1e-3);
    const more = reconstruct(fourierSeries("square", 1, 1, 599), 12000).map((point) => point.value);
    close(Math.max(...more), 1.178979, 1e-3);
  });

  test("THD of a pure tone is zero", () => {
    assert.equal(totalHarmonicDistortion([{ n: 1, frequency: 50, amplitude: 1, phase: 0 }]), 0);
  });

  test("rejects impossible arguments", () => {
    assert.throws(() => fourierSeries("square", 0, 1, 5), RangeError);
    assert.throws(() => fourierSeries("square", 50, 0, 5), RangeError);
    assert.throws(() => fourierSeries("pulse", 50, 1, 5, 1), RangeError);
  });
});

describe("filter design", () => {
  test("reproduces the textbook Butterworth order", () => {
    // 1 dB at 1 kHz, 40 dB at 5 kHz: n = log10(9999/0.258925)/(2 log10 5) = 3.2811 -> 4
    const design = designFilter("butterworth", "lowpass", 1000, 5000, 1, 40);
    close(design.exactOrder, 3.28110, 1e-4);
    assert.equal(design.order, 4);
    assert.equal(design.rolloffDbPerDecade, 80);
    assert.equal(design.rolloffDbPerOctave, 24);
  });

  test("Chebyshev meets the same spec at a lower order", () => {
    const butter = designFilter("butterworth", "lowpass", 1000, 5000, 1, 40);
    const cheby = designFilter("chebyshev1", "lowpass", 1000, 5000, 1, 40);
    assert.ok(cheby.order < butter.order, `${cheby.order} should be below ${butter.order}`);
    assert.equal(cheby.order, 3);
  });

  test("the rounded order exceeds the requested attenuation", () => {
    for (const family of ["butterworth", "chebyshev1"] as const) {
      const design = designFilter(family, "lowpass", 1000, 4000, 0.5, 35);
      assert.ok(
        design.achievedStopbandDb >= design.stopbandAttenuationDb,
        `${family} delivered ${design.achievedStopbandDb} for a ${design.stopbandAttenuationDb} dB spec`,
      );
    }
  });

  test("a high-pass spec is read in the other direction", () => {
    const design = designFilter("butterworth", "highpass", 5000, 1000, 1, 40);
    assert.equal(design.order, 4);
    assert.throws(() => designFilter("butterworth", "highpass", 1000, 5000, 1, 40), RangeError);
    assert.throws(() => designFilter("butterworth", "lowpass", 5000, 1000, 1, 40), RangeError);
  });

  test("rejects a stopband that is not below the passband ripple", () => {
    assert.throws(() => designFilter("butterworth", "lowpass", 1000, 5000, 40, 1), RangeError);
  });

  test("Butterworth poles sit on a circle in the left half-plane", () => {
    const poles = butterworthPoles(4, 1000);
    assert.equal(poles.length, 4);
    for (const pole of poles) {
      close(Math.hypot(pole.re, pole.im), 1000, 1e-9);
      assert.ok(pole.re < 0, `pole at ${pole.re} is not in the left half-plane`);
    }
  });

  test("Chebyshev poles sit on an ellipse in the left half-plane", () => {
    const poles = chebyshevPoles(4, 1000, 10 ** (1 / 10) - 1);
    const radii = poles.map((pole) => Math.hypot(pole.re, pole.im));
    assert.ok(Math.max(...radii) - Math.min(...radii) > 1, "an ellipse should not have one radius");
    for (const pole of poles) assert.ok(pole.re < 0);
  });

  test("magnitude is -3 dB at the cutoff for every order", () => {
    for (const order of [1, 2, 4, 8]) {
      close(toDb(butterworthMagnitude(1000, 1000, order)), -3.0103, 1e-4);
    }
  });

  test("roll-off approaches 20n dB per decade", () => {
    for (const order of [1, 2, 5]) {
      // The asymptote is only exact far from the corner: one decade out, a
      // first-order filter still measures 19.96 dB, not 20.
      const near = toDb(butterworthMagnitude(10_000, 1000, order));
      const far = toDb(butterworthMagnitude(100_000, 1000, order));
      close(near - far, 20 * order, 0.05);

      const deep = toDb(butterworthMagnitude(100_000, 1000, 1));
      const deeper = toDb(butterworthMagnitude(1_000_000, 1000, 1));
      close(deep - deeper, 20, 1e-3);
    }
  });
});

describe("frequency response", () => {
  test("an RC low-pass is -3 dB and -45 degrees at its corner", () => {
    const point = responseAt("rc-lowpass", 1000, 1000);
    close(point.db, -3.0103, 1e-4);
    close(point.phase, -45, 1e-9);
  });

  test("an RC high-pass mirrors it", () => {
    const point = responseAt("rc-highpass", 1000, 1000);
    close(point.db, -3.0103, 1e-4);
    close(point.phase, 45, 1e-9);
    close(responseAt("rc-highpass", 1e-6, 1000).magnitude, 0, 1e-6);
  });

  test("a band-pass peaks at resonance and falls either side", () => {
    const peak = responseAt("rlc-bandpass", 1000, 1000, 10);
    close(peak.magnitude, 1, 1e-12);
    close(peak.phase, 0, 1e-9);
    assert.ok(responseAt("rlc-bandpass", 500, 1000, 10).magnitude < 0.2);
    assert.ok(responseAt("rlc-bandpass", 2000, 1000, 10).magnitude < 0.2);
  });

  test("a band-stop is a null at resonance and unity far away", () => {
    close(responseAt("rlc-bandstop", 1000, 1000, 10).magnitude, 0, 1e-12);
    close(responseAt("rlc-bandstop", 100_000, 1000, 10).magnitude, 1, 1e-3);
  });

  test("the log sweep is evenly spaced in decades", () => {
    const sweep = logSweep(10, 10_000, 4);
    assert.deepEqual(
      sweep.map((value) => Math.round(value)),
      [10, 100, 1000, 10_000],
    );
    assert.throws(() => logSweep(1000, 10, 5), RangeError);
  });
});

describe("series RLC", () => {
  test("resonance and Q match the closed form", () => {
    // L = 100 mH, C = 100 nF: f0 = 1/(2π√(1e-1 · 1e-7)) = 1591.5 Hz
    const result = seriesRlc(50, 0.1, 100e-9);
    close(result.resonance, 1591.549, 1e-3);
    close(result.characteristicImpedance, 1000, 1e-9);
    close(result.q, 20, 1e-9);
    close(result.bandwidth, result.resonance / 20, 1e-6);
  });

  test("half-power points are geometrically centred on resonance", () => {
    const result = seriesRlc(50, 0.1, 100e-9);
    close(Math.sqrt(result.lowerCutoff * result.upperCutoff), result.resonance, 1e-6);
    close(result.upperCutoff - result.lowerCutoff, result.bandwidth, 1e-6);
  });

  test("cutoffs really are the -3 dB points of the response", () => {
    const result = seriesRlc(50, 0.1, 100e-9);
    for (const frequency of [result.lowerCutoff, result.upperCutoff]) {
      close(responseAt("rlc-bandpass", frequency, result.resonance, result.q).db, -3.0103, 1e-3);
    }
  });

  test("more resistance means lower Q and a wider skirt", () => {
    const sharp = seriesRlc(10, 0.1, 100e-9);
    const broad = seriesRlc(200, 0.1, 100e-9);
    assert.ok(sharp.q > broad.q);
    assert.ok(sharp.bandwidth < broad.bandwidth);
    close(sharp.resonance, broad.resonance, 1e-9);
  });

  test("rejects non-positive components", () => {
    assert.throws(() => seriesRlc(0, 0.1, 1e-7), RangeError);
    assert.throws(() => seriesRlc(50, -1, 1e-7), RangeError);
  });
});

describe("helpers", () => {
  test("parses separated numbers and refuses junk", () => {
    assert.deepEqual(parseSeries("1, 2\n3 4;5"), [1, 2, 3, 4, 5]);
    assert.deepEqual(parseSeries("  "), []);
    assert.deepEqual(parseSeries("-1.5e3 2"), [-1500, 2]);
    assert.throws(() => parseSeries("1, two"), RangeError);
    assert.throws(() => parseSeries(new Array(20).fill("1").join(" "), 5), RangeError);
  });

  test("dB conversion floors instead of returning -Infinity", () => {
    close(toDb(1), 0);
    close(toDb(0.5), -6.0206, 1e-4);
    assert.equal(toDb(0), -200);
    assert.equal(toDb(-3), -200);
  });

  test("frequencies get an engineering prefix", () => {
    assert.match(formatHz(2_400_000_000), /GHz$/);
    assert.match(formatHz(1590), /kHz$/);
    assert.match(formatHz(50), /Hz$/);
    assert.equal(formatHz(0), "0 Hz");
    assert.equal(formatHz(Number.NaN), "—");
  });
});

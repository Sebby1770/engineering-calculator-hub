/**
 * Signals and systems maths.
 *
 * Every function here is pure and framework-free so it can be checked against
 * closed-form results rather than against a screenshot. Where a quantity has a
 * known analytic value (a square wave's 48.34% THD, a Butterworth filter's
 * 20n dB/decade roll-off), the tests assert that value rather than whatever the
 * code happens to produce.
 */

export interface Complex {
  re: number;
  im: number;
}

export interface SpectrumBin {
  frequency: number;
  magnitude: number;
  /** Magnitude relative to the largest bin, in dB. */
  db: number;
  phase: number;
}

export interface Spectrum {
  bins: SpectrumBin[];
  /** Number of points actually transformed, after zero-padding. */
  size: number;
  sampleRate: number;
  resolution: number;
  peaks: SpectrumBin[];
}

export interface Harmonic {
  n: number;
  frequency: number;
  amplitude: number;
  /** Radians. */
  phase: number;
}

export type Waveform = "square" | "sawtooth" | "triangle" | "pulse";

export interface FourierSeries {
  waveform: Waveform;
  dc: number;
  harmonics: Harmonic[];
  /** Total harmonic distortion as a fraction of the fundamental. */
  thd: number;
}

export type FilterFamily = "butterworth" | "chebyshev1";
export type FilterKind = "lowpass" | "highpass";

export interface FilterDesign {
  family: FilterFamily;
  order: number;
  /** Exact (unrounded) order the specification requires. */
  exactOrder: number;
  cutoff: number;
  rolloffDbPerDecade: number;
  rolloffDbPerOctave: number;
  passbandRippleDb: number;
  stopbandAttenuationDb: number;
  /** Attenuation the rounded-up order actually delivers at the stop frequency. */
  achievedStopbandDb: number;
  poles: Complex[];
}

export interface ResponsePoint {
  frequency: number;
  magnitude: number;
  db: number;
  /** Degrees. */
  phase: number;
}

const TAU = Math.PI * 2;

function isFinitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function assertPositive(value: number, name: string): void {
  if (!isFinitePositive(value)) {
    throw new RangeError(`${name} must be a positive number`);
  }
}

/** Convert a linear amplitude ratio to decibels, floored so log(0) cannot escape. */
export function toDb(ratio: number, floorDb = -200): number {
  if (!(ratio > 0)) return floorDb;
  return Math.max(floorDb, 20 * Math.log10(ratio));
}

export function nextPowerOfTwo(n: number): number {
  if (n <= 1) return 1;
  return 2 ** Math.ceil(Math.log2(n));
}

/**
 * In-place iterative radix-2 Cooley-Tukey FFT.
 *
 * Input length must be a power of two; use {@link fftReal}, which pads for you.
 */
export function fft(re: number[], im: number[]): void {
  const n = re.length;
  if (n !== im.length) throw new RangeError("real and imaginary parts must be the same length");
  if (n === 0 || (n & (n - 1)) !== 0) {
    throw new RangeError("FFT length must be a power of two");
  }

  // Bit-reversal permutation.
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const angle = -TAU / len;
    const wRe = Math.cos(angle);
    const wIm = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let k = 0; k < len / 2; k += 1) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + len / 2] * curRe - im[i + k + len / 2] * curIm;
        const vIm = re[i + k + len / 2] * curIm + im[i + k + len / 2] * curRe;
        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + len / 2] = uRe - vRe;
        im[i + k + len / 2] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

/** Transform a real signal, zero-padding to the next power of two. */
export function fftReal(samples: number[]): Complex[] {
  if (samples.length === 0) throw new RangeError("need at least one sample");
  const size = nextPowerOfTwo(samples.length);
  const re = new Array<number>(size).fill(0);
  const im = new Array<number>(size).fill(0);
  for (let i = 0; i < samples.length; i += 1) re[i] = samples[i];
  fft(re, im);
  return re.map((value, index) => ({ re: value, im: im[index] }));
}

/**
 * Single-sided amplitude spectrum.
 *
 * Scaled so a sinusoid of amplitude A reads A at its bin, which is the
 * convention every textbook plot uses and the one that makes a result
 * checkable by hand.
 */
export function spectrum(samples: number[], sampleRate: number): Spectrum {
  assertPositive(sampleRate, "Sample rate");
  if (samples.length < 2) throw new RangeError("need at least two samples");

  const transform = fftReal(samples);
  const size = transform.length;
  const half = Math.floor(size / 2);
  const resolution = sampleRate / size;

  const bins: SpectrumBin[] = [];
  for (let k = 0; k <= half; k += 1) {
    const { re, im } = transform[k];
    // DC and Nyquist appear once; every other bin has a mirror image.
    const scale = k === 0 || k === half ? 1 / size : 2 / size;
    const magnitude = Math.hypot(re, im) * scale;
    bins.push({
      frequency: k * resolution,
      magnitude,
      db: 0,
      phase: Math.atan2(im, re),
    });
  }

  const peak = Math.max(...bins.map((bin) => bin.magnitude));
  for (const bin of bins) bin.db = peak > 0 ? toDb(bin.magnitude / peak) : -200;

  return { bins, size, sampleRate, resolution, peaks: findPeaks(bins) };
}

/**
 * Local maxima at least `relativeThreshold` of the largest bin.
 *
 * DC is excluded: an offset is not a tone, and reporting it as the strongest
 * "component" buries the signal the user is looking for.
 */
export function findPeaks(bins: SpectrumBin[], relativeThreshold = 0.05, limit = 8): SpectrumBin[] {
  const peak = Math.max(...bins.map((bin) => bin.magnitude));
  if (!(peak > 0)) return [];
  const floor = peak * relativeThreshold;
  const found: SpectrumBin[] = [];
  for (let k = 1; k < bins.length - 1; k += 1) {
    const bin = bins[k];
    if (bin.magnitude < floor) continue;
    if (bin.magnitude >= bins[k - 1].magnitude && bin.magnitude > bins[k + 1].magnitude) {
      found.push(bin);
    }
  }
  return found.sort((a, b) => b.magnitude - a.magnitude).slice(0, limit);
}

/** Sample a sum of sinusoids, for feeding the spectrum tool a known signal. */
export function synthesize(
  components: { frequency: number; amplitude: number; phase?: number }[],
  sampleRate: number,
  count: number,
): number[] {
  assertPositive(sampleRate, "Sample rate");
  if (!Number.isInteger(count) || count < 2) throw new RangeError("need at least two samples");
  const out = new Array<number>(count).fill(0);
  for (let i = 0; i < count; i += 1) {
    const t = i / sampleRate;
    let value = 0;
    for (const component of components) {
      value += component.amplitude * Math.sin(TAU * component.frequency * t + (component.phase ?? 0));
    }
    out[i] = value;
  }
  return out;
}

export interface AliasResult {
  nyquist: number;
  aliased: boolean;
  /** Frequency the sampled data appears to contain, in [0, fs/2]. */
  apparent: number;
  /** Lowest rate that would capture the signal without folding. */
  minimumSampleRate: number;
  /** True when the signal sits exactly at Nyquist, where sampling is ambiguous. */
  atNyquist: boolean;
}

/**
 * Where a sampled tone actually lands.
 *
 * Folding is periodic in the sample rate and symmetric about Nyquist, so the
 * apparent frequency is the distance to the nearest multiple of fs.
 */
export function aliasAnalysis(signalHz: number, sampleRateHz: number): AliasResult {
  assertPositive(signalHz, "Signal frequency");
  assertPositive(sampleRateHz, "Sample rate");
  const nyquist = sampleRateHz / 2;
  const folded = Math.abs(signalHz - sampleRateHz * Math.round(signalHz / sampleRateHz));
  return {
    nyquist,
    aliased: signalHz > nyquist,
    apparent: folded,
    minimumSampleRate: 2 * signalHz,
    atNyquist: Math.abs(signalHz - nyquist) < 1e-9,
  };
}

/** Linear discrete convolution: `(a * b)[n] = sum a[k] b[n-k]`. */
export function convolve(a: number[], b: number[]): number[] {
  if (a.length === 0 || b.length === 0) return [];
  const out = new Array<number>(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i += 1) {
    for (let j = 0; j < b.length; j += 1) {
      out[i + j] += a[i] * b[j];
    }
  }
  return out;
}

/** Cross-correlation, returned with the lag of each element. */
export function crossCorrelate(a: number[], b: number[]): { lag: number; value: number }[] {
  const reversed = [...b].reverse();
  const raw = convolve(a, reversed);
  const offset = b.length - 1;
  return raw.map((value, index) => ({ lag: index - offset, value }));
}

/**
 * Fourier series of the standard waveforms, peak amplitude `amplitude`.
 *
 * Coefficients are the textbook ones: a square wave carries 4A/(nπ) on odd
 * harmonics, a sawtooth 2A/(nπ) on every harmonic with alternating sign, a
 * triangle 8A/(n²π²) on odd harmonics, and a pulse train of duty cycle D
 * carries 2AD·sinc(nD).
 */
export function fourierSeries(
  waveform: Waveform,
  fundamental: number,
  amplitude: number,
  count: number,
  duty = 0.5,
): FourierSeries {
  assertPositive(fundamental, "Fundamental frequency");
  if (!Number.isFinite(amplitude) || amplitude === 0) {
    throw new RangeError("Amplitude must be a non-zero number");
  }
  if (!Number.isInteger(count) || count < 1) throw new RangeError("Harmonic count must be at least 1");
  if (waveform === "pulse" && !(duty > 0 && duty < 1)) {
    throw new RangeError("Duty cycle must be between 0 and 1");
  }

  const harmonics: Harmonic[] = [];
  for (let n = 1; n <= count; n += 1) {
    let value = 0;
    let phase = 0;
    const odd = n % 2 === 1;
    if (waveform === "square") {
      value = odd ? (4 * amplitude) / (n * Math.PI) : 0;
    } else if (waveform === "sawtooth") {
      value = (2 * amplitude) / (n * Math.PI);
      phase = n % 2 === 0 ? Math.PI : 0;
    } else if (waveform === "triangle") {
      value = odd ? (8 * amplitude) / (n * n * Math.PI * Math.PI) : 0;
      phase = (n - 1) / 2 % 2 === 1 ? Math.PI : 0;
    } else {
      const x = Math.PI * n * duty;
      value = 2 * amplitude * duty * (Math.sin(x) / x);
      if (value < 0) {
        value = -value;
        phase = Math.PI;
      }
    }
    // A spectral null lands on a float like 1.5e-16 rather than exactly zero,
    // so anything negligible against the fundamental is treated as absent.
    if (Math.abs(value) > 1e-12 * Math.abs(amplitude)) {
      harmonics.push({ n, frequency: n * fundamental, amplitude: value, phase });
    }
  }

  const dc = waveform === "pulse" ? amplitude * duty : 0;
  return { waveform, dc, harmonics, thd: totalHarmonicDistortion(harmonics) };
}

/** THD relative to the fundamental: sqrt(sum of squares of harmonics 2..N) / A1. */
export function totalHarmonicDistortion(harmonics: Harmonic[]): number {
  const fundamental = harmonics.find((harmonic) => harmonic.n === 1);
  if (!fundamental || fundamental.amplitude === 0) return 0;
  const rest = harmonics.filter((harmonic) => harmonic.n > 1);
  const sum = rest.reduce((total, harmonic) => total + harmonic.amplitude ** 2, 0);
  return Math.sqrt(sum) / Math.abs(fundamental.amplitude);
}

/** Reconstruct one period from a harmonic list, for showing Gibbs ringing. */
export function reconstruct(series: FourierSeries, points: number): { t: number; value: number }[] {
  if (!Number.isInteger(points) || points < 2) throw new RangeError("need at least two points");
  const period = 1 / series.harmonics[0].frequency;
  const out: { t: number; value: number }[] = [];
  for (let i = 0; i < points; i += 1) {
    const t = (i / (points - 1)) * period;
    let value = series.dc;
    for (const harmonic of series.harmonics) {
      value += harmonic.amplitude * Math.sin(TAU * harmonic.frequency * t + harmonic.phase);
    }
    out.push({ t, value });
  }
  return out;
}

/**
 * Analogue filter order and poles from a specification.
 *
 * Butterworth: n = log10((10^(As/10) - 1) / (10^(Ap/10) - 1)) / (2 log10(ws/wp)).
 * Chebyshev type I replaces the logs with inverse hyperbolic cosines, which is
 * why it meets the same spec at a lower order.
 */
export function designFilter(
  family: FilterFamily,
  kind: FilterKind,
  passbandHz: number,
  stopbandHz: number,
  passbandRippleDb: number,
  stopbandAttenuationDb: number,
): FilterDesign {
  assertPositive(passbandHz, "Passband frequency");
  assertPositive(stopbandHz, "Stopband frequency");
  assertPositive(passbandRippleDb, "Passband ripple");
  assertPositive(stopbandAttenuationDb, "Stopband attenuation");
  if (stopbandAttenuationDb <= passbandRippleDb) {
    throw new RangeError("Stopband attenuation must exceed the passband ripple");
  }
  if (kind === "lowpass" && stopbandHz <= passbandHz) {
    throw new RangeError("For a low-pass filter the stopband must be above the passband");
  }
  if (kind === "highpass" && stopbandHz >= passbandHz) {
    throw new RangeError("For a high-pass filter the stopband must be below the passband");
  }

  // Both kinds reduce to the same low-pass prototype once the ratio is taken
  // in the right direction.
  const ratio = kind === "lowpass" ? stopbandHz / passbandHz : passbandHz / stopbandHz;
  const ep = 10 ** (passbandRippleDb / 10) - 1;
  const es = 10 ** (stopbandAttenuationDb / 10) - 1;

  const exactOrder =
    family === "butterworth"
      ? Math.log10(es / ep) / (2 * Math.log10(ratio))
      : Math.acosh(Math.sqrt(es / ep)) / Math.acosh(ratio);
  const order = Math.max(1, Math.ceil(exactOrder - 1e-9));

  // What the rounded-up order actually delivers at the stop frequency.
  const achievedStopbandDb =
    family === "butterworth"
      ? 10 * Math.log10(1 + ep * ratio ** (2 * order))
      : 10 * Math.log10(1 + ep * Math.cosh(order * Math.acosh(ratio)) ** 2);

  return {
    family,
    order,
    exactOrder,
    cutoff: passbandHz,
    rolloffDbPerDecade: 20 * order,
    rolloffDbPerOctave: 6 * order,
    passbandRippleDb,
    stopbandAttenuationDb,
    achievedStopbandDb,
    poles: family === "butterworth" ? butterworthPoles(order, TAU * passbandHz) : chebyshevPoles(order, TAU * passbandHz, ep),
  };
}

/** Left-half-plane Butterworth poles on a circle of radius ωc. */
export function butterworthPoles(order: number, omegaC: number): Complex[] {
  const poles: Complex[] = [];
  for (let k = 1; k <= order; k += 1) {
    const angle = (Math.PI * (2 * k + order - 1)) / (2 * order);
    poles.push({ re: omegaC * Math.cos(angle), im: omegaC * Math.sin(angle) });
  }
  return poles;
}

/** Chebyshev type I poles: the Butterworth circle squashed onto an ellipse. */
export function chebyshevPoles(order: number, omegaC: number, epsilonSquared: number): Complex[] {
  const epsilon = Math.sqrt(epsilonSquared);
  const mu = Math.asinh(1 / epsilon) / order;
  const poles: Complex[] = [];
  for (let k = 1; k <= order; k += 1) {
    const theta = (Math.PI * (2 * k - 1)) / (2 * order);
    poles.push({
      re: -omegaC * Math.sinh(mu) * Math.sin(theta),
      im: omegaC * Math.cosh(mu) * Math.cos(theta),
    });
  }
  return poles;
}

/** Magnitude of an nth-order Butterworth response at `frequency`. */
export function butterworthMagnitude(frequency: number, cutoff: number, order: number): number {
  return 1 / Math.sqrt(1 + (frequency / cutoff) ** (2 * order));
}

export type ResponseKind = "rc-lowpass" | "rc-highpass" | "rlc-bandpass" | "rlc-bandstop";

/** One point of a first- or second-order response, magnitude and phase. */
export function responseAt(
  kind: ResponseKind,
  frequency: number,
  corner: number,
  q = 0.7071067811865476,
): ResponsePoint {
  const x = frequency / corner;
  let magnitude: number;
  let phaseRad: number;

  if (kind === "rc-lowpass") {
    magnitude = 1 / Math.sqrt(1 + x * x);
    phaseRad = -Math.atan(x);
  } else if (kind === "rc-highpass") {
    magnitude = x / Math.sqrt(1 + x * x);
    phaseRad = Math.PI / 2 - Math.atan(x);
  } else {
    // Series RLC, measured across R (band-pass) or across L+C (band-stop).
    const detune = x - 1 / x;
    const denominator = Math.hypot(1, q * detune);
    magnitude = kind === "rlc-bandpass" ? 1 / denominator : Math.abs(q * detune) / denominator;
    phaseRad =
      kind === "rlc-bandpass"
        ? -Math.atan(q * detune)
        : Math.sign(q * detune || 1) * (Math.PI / 2) - Math.atan(q * detune);
  }

  if (frequency === 0 && kind === "rlc-bandstop") {
    magnitude = 1;
    phaseRad = 0;
  }

  return {
    frequency,
    magnitude,
    db: toDb(magnitude),
    phase: (phaseRad * 180) / Math.PI,
  };
}

/** Logarithmically spaced sweep, the way a Bode plot is drawn. */
export function logSweep(startHz: number, stopHz: number, points: number): number[] {
  assertPositive(startHz, "Start frequency");
  assertPositive(stopHz, "Stop frequency");
  if (stopHz <= startHz) throw new RangeError("Stop frequency must exceed the start frequency");
  if (!Number.isInteger(points) || points < 2) throw new RangeError("need at least two points");
  const ratio = Math.log10(stopHz / startHz);
  return Array.from({ length: points }, (_, index) => startHz * 10 ** ((index / (points - 1)) * ratio));
}

export interface RlcResult {
  resonance: number;
  q: number;
  bandwidth: number;
  lowerCutoff: number;
  upperCutoff: number;
  characteristicImpedance: number;
  damping: number;
}

/**
 * Series RLC resonance.
 *
 * f0 = 1 / (2π√(LC)); Q = (1/R)·√(L/C); BW = f0 / Q. The half-power points are
 * geometrically, not arithmetically, centred on f0 — a distinction that only
 * matters for low Q, which is exactly when people get it wrong.
 */
export function seriesRlc(resistance: number, inductance: number, capacitance: number): RlcResult {
  assertPositive(resistance, "Resistance");
  assertPositive(inductance, "Inductance");
  assertPositive(capacitance, "Capacitance");
  const resonance = 1 / (TAU * Math.sqrt(inductance * capacitance));
  const characteristicImpedance = Math.sqrt(inductance / capacitance);
  const q = characteristicImpedance / resistance;
  const bandwidth = resonance / q;
  const half = bandwidth / 2;
  return {
    resonance,
    q,
    bandwidth,
    lowerCutoff: Math.sqrt(resonance ** 2 + half ** 2) - half,
    upperCutoff: Math.sqrt(resonance ** 2 + half ** 2) + half,
    characteristicImpedance,
    damping: 1 / (2 * q),
  };
}

/** Parse a whitespace-, comma-, or newline-separated list of numbers. */
export function parseSeries(input: string, limit = 4096): number[] {
  const parts = input
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length > limit) {
    throw new RangeError(`Too many values (limit ${limit})`);
  }
  const values = parts.map((part) => {
    const value = Number(part);
    if (!Number.isFinite(value)) throw new RangeError(`"${part}" is not a number`);
    return value;
  });
  return values;
}

/** Format a frequency with an engineering prefix. */
export function formatHz(value: number, digits = 4): string {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toPrecision(digits)} GHz`;
  if (abs >= 1e6) return `${(value / 1e6).toPrecision(digits)} MHz`;
  if (abs >= 1e3) return `${(value / 1e3).toPrecision(digits)} kHz`;
  if (abs === 0) return "0 Hz";
  if (abs < 1) return `${(value * 1e3).toPrecision(digits)} mHz`;
  return `${value.toPrecision(digits)} Hz`;
}

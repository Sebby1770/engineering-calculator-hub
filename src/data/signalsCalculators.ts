import { CalculatorConfig } from "@/types";

/**
 * Signals & Systems.
 *
 * The category was declared in `categories.ts` from the start but had no
 * calculators behind it, so it was filtered out of every menu — a promise the
 * site never kept. These six fill it.
 */
export const signalsCalculators: CalculatorConfig[] = [
  {
    meta: {
      slug: "fft-spectrum-analyzer",
      title: "FFT Spectrum Analyzer — Find the Frequencies in a Signal",
      shortTitle: "FFT Spectrum",
      description:
        "Run a fast Fourier transform over a list of samples and read off the frequency, amplitude, and phase of every component.",
      category: "signals",
      icon: "S",
      keywords: [
        "fft calculator",
        "spectrum analyzer",
        "dft calculator",
        "frequency analysis",
        "signal frequency components",
        "fourier transform online",
      ],
      popular: true,
      new: true,
    },
    formula: "X[k] = Σ x[n]·e^(−j2πkn/N),  f_k = k·fs/N",
    formulaExplanation:
      "The discrete Fourier transform correlates the signal against a complex sinusoid at each bin frequency. Bin k corresponds to k·fs/N hertz, so the resolution of the result is the sample rate divided by the transform length — the only way to resolve two close tones is to record for longer. Amplitudes here are single-sided and scaled by 2/N, so a sinusoid of amplitude A reads A at its bin.",
    exampleUsage:
      "128 samples of a 64 Hz and 256 Hz mixture taken at 1024 Hz give 8 Hz bins. Both tones land exactly on a bin, so the spectrum shows two clean peaks at their true amplitudes with no leakage into the neighbours.",
    faqs: [
      {
        question: "Why does my peak sit between two bins?",
        answer:
          "Because the tone is not an exact multiple of the bin width, its energy spreads across neighbouring bins. This is spectral leakage. Capture a whole number of cycles, record for longer to narrow the bins, or apply a window function before transforming.",
      },
      {
        question: "What frequency resolution do I get?",
        answer:
          "Sample rate divided by transform size. 1024 samples at 48 kHz gives 46.9 Hz bins. Zero-padding makes the plot look smoother by interpolating between bins, but it adds no real resolution — only a longer recording does that.",
      },
      {
        question: "Why is the highest frequency shown only half the sample rate?",
        answer:
          "That is the Nyquist limit. A real-valued signal has a symmetric spectrum, so everything above fs/2 is a mirror image of what is below it and carries no extra information.",
      },
    ],
    relatedSlugs: ["nyquist-sampling-calculator", "fourier-series-calculator", "frequency-calculator"],
  },
  {
    meta: {
      slug: "nyquist-sampling-calculator",
      title: "Nyquist Sampling & Aliasing Calculator",
      shortTitle: "Nyquist & Aliasing",
      description:
        "Check whether a sample rate is fast enough for a signal, and find the frequency an undersampled tone will masquerade as.",
      category: "signals",
      icon: "S",
      keywords: [
        "nyquist calculator",
        "aliasing calculator",
        "sampling rate calculator",
        "nyquist frequency",
        "anti-aliasing filter",
        "undersampling",
      ],
      popular: true,
      new: true,
    },
    formula: "f_N = fs/2,  f_alias = |f − fs·round(f/fs)|",
    formulaExplanation:
      "Sampling replicates a signal's spectrum at every multiple of the sample rate. Anything above the Nyquist frequency fs/2 folds back into the band, landing at its distance from the nearest multiple of fs. The fold is indistinguishable from a real tone at that frequency, which is why an anti-aliasing filter has to sit before the converter and not after it.",
    exampleUsage:
      "A 25 kHz tone sampled at 44.1 kHz exceeds the 22.05 kHz Nyquist limit. It folds to |25000 − 44100| = 19.1 kHz and appears in the recording as a 19.1 kHz tone that no later processing can remove.",
    faqs: [
      {
        question: "Is sampling at exactly twice the frequency enough?",
        answer:
          "In theory the limit is greater than twice, not equal to it. At exactly twice, the samples can land on the zero crossings and capture nothing, so the recovered amplitude depends on phase. Practical systems leave a guard band: CD audio uses 44.1 kHz for a 20 kHz bandwidth.",
      },
      {
        question: "Can I remove aliasing in software afterwards?",
        answer:
          "No. Once folded, the alias occupies the same frequency as legitimate signal content and the two are mathematically identical. It has to be filtered out in the analogue domain before the converter samples it.",
      },
      {
        question: "What is undersampling then?",
        answer:
          "Deliberate aliasing. If a signal occupies a narrow band well above baseband, sampling below the Nyquist rate for its highest frequency folds that band down to baseband intact. It works only when a band-pass filter guarantees nothing else is present to fold on top of it.",
      },
    ],
    relatedSlugs: ["fft-spectrum-analyzer", "frequency-calculator", "frequency-to-period-converter"],
  },
  {
    meta: {
      slug: "filter-designer-calculator",
      title: "Butterworth & Chebyshev Filter Order Calculator",
      shortTitle: "Filter Designer",
      description:
        "Turn a filter specification into the order you need, the roll-off it gives, and the pole locations that realise it.",
      category: "signals",
      icon: "S",
      keywords: [
        "butterworth filter calculator",
        "chebyshev filter design",
        "filter order calculator",
        "filter design tool",
        "roll off db per decade",
        "filter poles",
      ],
      new: true,
    },
    formula: "n ≥ log₁₀[(10^(As/10) − 1)/(10^(Ap/10) − 1)] / (2·log₁₀(ωs/ωp))",
    formulaExplanation:
      "The order is whatever it takes to get from the passband ripple you tolerate to the stopband attenuation you need, across the transition you allow. Butterworth uses logarithms; Chebyshev type I replaces them with inverse hyperbolic cosines, which is why it meets the same specification at a lower order — paid for with ripple in the passband. Order must be a whole number, so it is always rounded up, and the realised filter beats the specification slightly.",
    exampleUsage:
      "1 dB of ripple to 1 kHz and 40 dB of rejection by 5 kHz needs n = 3.28, so a 4th-order Butterworth. That gives 80 dB/decade and 44.9 dB at 5 kHz. A Chebyshev type I meets the same specification at 3rd order.",
    faqs: [
      {
        question: "Butterworth or Chebyshev?",
        answer:
          "Butterworth is maximally flat in the passband and rolls off gently; Chebyshev trades passband ripple for a steeper transition at the same order. Choose Butterworth when passband accuracy matters, Chebyshev when board space or component count is the constraint.",
      },
      {
        question: "Why is the gain −3 dB at the corner no matter the order?",
        answer:
          "The Butterworth response is 1/√(1 + (ω/ωc)^2n), which equals 1/√2 at ω = ωc for every n. Higher order changes how fast it falls after the corner, not the value at it.",
      },
      {
        question: "What do the poles tell me?",
        answer:
          "They are the roots of the denominator of the transfer function, and they all sit in the left half of the s-plane, which is what makes the filter stable. Butterworth poles lie on a circle of radius ωc; Chebyshev poles lie on an ellipse. Each conjugate pair becomes one second-order stage when you build it.",
      },
    ],
    relatedSlugs: ["bode-plot-calculator", "rlc-resonance-calculator", "rc-time-constant-calculator"],
  },
  {
    meta: {
      slug: "bode-plot-calculator",
      title: "Bode Plot Calculator — Magnitude and Phase Response",
      shortTitle: "Bode Plot",
      description:
        "Plot the magnitude and phase of a first- or second-order network and read the gain at any frequency.",
      category: "signals",
      icon: "S",
      keywords: [
        "bode plot calculator",
        "frequency response calculator",
        "magnitude and phase plot",
        "rc filter response",
        "transfer function plot",
        "cutoff frequency",
      ],
      new: true,
    },
    formula: "|H(jω)| = 1/√(1 + (f/f_c)²),  ∠H = −arctan(f/f_c)",
    formulaExplanation:
      "A Bode plot draws gain in decibels against a logarithmic frequency axis, which turns each pole into a straight-line asymptote. A first-order pole bends the magnitude by −20 dB/decade and swings the phase through 90°, reaching exactly −3.01 dB and −45° at the corner. A second-order resonance is set by its Q: higher Q means a taller peak and a faster phase transition.",
    exampleUsage:
      "An RC low-pass with a 1 kHz corner is −3.01 dB and −45° at 1 kHz, roughly −20 dB and −84° at 10 kHz, and −40 dB by 100 kHz.",
    faqs: [
      {
        question: "Why decibels and a log axis?",
        answer:
          "Because they turn multiplication into addition and curves into straight lines. Cascade two stages and their decibel responses add; each pole contributes a fixed −20 dB/decade slope, so a complicated response can be sketched from its corner frequencies alone.",
      },
      {
        question: "What is Q in a second-order response?",
        answer:
          "The ratio of stored to dissipated energy per cycle. It sets the sharpness of the resonance: bandwidth is f₀/Q, so Q = 10 gives a peak ten times narrower than Q = 1. Below Q = 0.5 the response is overdamped and shows no peak at all.",
      },
      {
        question: "Why does phase matter?",
        answer:
          "In a feedback loop it decides stability. If the loop gain still exceeds unity where the phase reaches −180°, the feedback becomes positive and the circuit oscillates. Phase margin is how much headroom is left at the unity-gain frequency.",
      },
    ],
    relatedSlugs: ["filter-designer-calculator", "rlc-resonance-calculator", "rc-time-constant-calculator"],
  },
  {
    meta: {
      slug: "fourier-series-calculator",
      title: "Fourier Series Calculator — Harmonics of Standard Waveforms",
      shortTitle: "Fourier Series",
      description:
        "Expand a square, sawtooth, triangle, or pulse wave into its harmonics, with amplitudes, THD, and a reconstruction.",
      category: "signals",
      icon: "S",
      keywords: [
        "fourier series calculator",
        "harmonics calculator",
        "square wave harmonics",
        "thd calculator",
        "gibbs phenomenon",
        "waveform harmonics",
      ],
      new: true,
    },
    formula: "Square: 4A/(nπ) for odd n.  Triangle: 8A/(n²π²) for odd n.  Sawtooth: 2A/(nπ).",
    formulaExplanation:
      "Any periodic waveform is a sum of harmonics of its fundamental. How fast their amplitudes fall determines how sharp the waveform is: a square wave's harmonics fall as 1/n and it has instantaneous edges, while a triangle's fall as 1/n² and its corners are gentler. The harmonic content is exactly what a spectrum analyser sees, and what a bandwidth-limited channel truncates.",
    exampleUsage:
      "A 1 V square wave at 50 Hz has a 1.27 V fundamental at 50 Hz, 0.42 V at 150 Hz, and 0.25 V at 250 Hz. Its total harmonic distortion converges on √(π²/8 − 1) = 48.34%.",
    faqs: [
      {
        question: "Why does a square wave have no even harmonics?",
        answer:
          "It has half-wave symmetry: the second half of each period is the exact negative of the first. Every even harmonic repeats itself over that half period rather than inverting, so it cannot contribute. Add a DC offset or change the duty cycle away from 50% and the even harmonics appear.",
      },
      {
        question: "What is the ripple near the edges of the reconstruction?",
        answer:
          "The Gibbs phenomenon. A truncated Fourier series always overshoots a discontinuity by about 9% of the jump. Adding harmonics squeezes the ripple closer to the edge but never reduces its height — the overshoot converges to 1.17898 times the half-jump.",
      },
      {
        question: "How is THD calculated here?",
        answer:
          "As the root sum of squares of every harmonic above the fundamental, divided by the fundamental. That is the THD-F convention used by most instruments. Because the series is infinite, the figure creeps toward its analytic value as you include more harmonics.",
      },
    ],
    relatedSlugs: ["fft-spectrum-analyzer", "frequency-calculator", "wavelength-calculator"],
  },
  {
    meta: {
      slug: "convolution-calculator",
      title: "Convolution & Cross-Correlation Calculator",
      shortTitle: "Convolution",
      description:
        "Convolve a signal with an impulse response, or cross-correlate two sequences to find the lag where they line up.",
      category: "signals",
      icon: "S",
      keywords: [
        "convolution calculator",
        "discrete convolution",
        "cross correlation calculator",
        "impulse response",
        "fir filter output",
        "signal processing calculator",
      ],
      new: true,
    },
    formula: "y[n] = Σ x[k]·h[n − k]",
    formulaExplanation:
      "Convolution is what a linear time-invariant system does to a signal: flip the impulse response, slide it along the input, and sum the overlap at each position. It is the reason an impulse response fully describes such a system. Cross-correlation is the same sum without the flip, which turns it into a similarity measure — its peak marks the lag at which a pattern best matches the signal.",
    exampleUsage:
      "Convolving [1, 2, 3] with [1, 1] gives [1, 3, 5, 3], the coefficients of (1 + 2x + 3x²)(1 + x). A 4-point moving average convolved with a step settles at the step's level after four samples.",
    faqs: [
      {
        question: "Why is the output longer than the input?",
        answer:
          "An N-point signal convolved with an M-point response is N + M − 1 points long. The response starts producing output as soon as it overlaps the first sample and keeps ringing until it has passed the last one, which is exactly the delay a real filter adds.",
      },
      {
        question: "When should I use correlation instead?",
        answer:
          "When you are looking for a known pattern rather than filtering. Correlation peaks at the lag where the pattern best aligns, which is how radar ranging, GPS acquisition, and template matching all work.",
      },
      {
        question: "Is convolution the same as multiplying spectra?",
        answer:
          "Yes — convolution in time is multiplication in frequency, and vice versa. That equivalence is why fast convolution of long signals is done by transforming, multiplying, and transforming back rather than by the direct sum.",
      },
    ],
    relatedSlugs: ["fft-spectrum-analyzer", "matrix-multiply-calculator", "fourier-series-calculator"],
  },
  {
    meta: {
      slug: "rlc-resonance-calculator",
      title: "Series RLC Resonance Calculator — f₀, Q, and Bandwidth",
      shortTitle: "RLC Resonance",
      description:
        "Find the resonant frequency, Q factor, bandwidth, and half-power points of a series RLC circuit.",
      category: "signals",
      icon: "S",
      keywords: [
        "rlc resonance calculator",
        "resonant frequency calculator",
        "q factor calculator",
        "bandwidth calculator",
        "tank circuit",
        "damping ratio",
      ],
      popular: true,
      new: true,
    },
    formula: "f₀ = 1/(2π√(LC)),  Q = (1/R)·√(L/C),  BW = f₀/Q",
    formulaExplanation:
      "At resonance the inductive and capacitive reactances cancel, leaving only the resistance, so a series circuit draws maximum current. Q compares the energy stored to the energy dissipated each cycle and sets how sharp that peak is. The half-power points sit at ±BW/2 around a geometric centre, so f₀ is the geometric mean of the two cutoffs, not the arithmetic mean.",
    exampleUsage:
      "100 mH with 100 nF resonates at 1591.5 Hz. With 50 Ω of series resistance, √(L/C) = 1000 Ω gives Q = 20, a bandwidth of 79.6 Hz, and half-power points at 1552 Hz and 1631 Hz.",
    faqs: [
      {
        question: "Why does resistance not change the resonant frequency?",
        answer:
          "Resonance is where the reactances cancel, and that depends only on L and C. Resistance controls how much current flows and how sharp the peak is, not where it sits. It does shift the frequency of peak stored energy slightly in some configurations, but not the series-current resonance.",
      },
      {
        question: "Is f₀ halfway between the two cutoffs?",
        answer:
          "Not quite. The relationship is geometric: f₀ = √(f₁·f₂). At high Q the two are nearly identical, which is why the approximation usually passes unnoticed. At low Q the difference is significant.",
      },
      {
        question: "What does the damping ratio tell me?",
        answer:
          "ζ = 1/(2Q) describes the step response. Below 1 the circuit is underdamped and rings; at 1 it is critically damped and settles as fast as possible without overshoot; above 1 it is overdamped and sluggish.",
      },
    ],
    relatedSlugs: ["bode-plot-calculator", "filter-designer-calculator", "rc-time-constant-calculator"],
  },
];

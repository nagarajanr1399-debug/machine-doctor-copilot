// Synthesizes a realistic low-level CNC shop-floor background noise bed (hum + air hiss)
// using Web Audio API for demo mode testing without external audio dependencies.

export class FactoryNoiseBed {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private active = false;

  start() {
    if (this.active) return;
    const ctx = new AudioContext();
    this.ctx = ctx;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.08;
    masterGain.connect(ctx.destination);
    this.gain = masterGain;

    // 1. 120Hz spindle motor / transformer hum
    const osc1 = ctx.createOscillator();
    osc1.type = "sawtooth";
    osc1.frequency.value = 118;
    const humFilter = ctx.createBiquadFilter();
    humFilter.type = "lowpass";
    humFilter.frequency.value = 260;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.35;
    osc1.connect(humFilter);
    humFilter.connect(humGain);
    humGain.connect(masterGain);
    osc1.start();

    // 2. Filtered pink-like pneumatic shop floor hiss
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      output[i] = (b0 + b1 + b2 + white * 0.1848) * 0.08;
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 900;
    band.Q.value = 0.7;
    noiseSrc.connect(band);
    band.connect(masterGain);
    noiseSrc.start();

    this.active = true;
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    if (this.ctx && this.ctx.state !== "closed") {
      void this.ctx.close();
    }
    this.ctx = null;
    this.gain = null;
  }

  isRunning() {
    return this.active;
  }
}

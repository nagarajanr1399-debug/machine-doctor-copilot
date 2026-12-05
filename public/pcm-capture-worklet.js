// AudioWorkletProcessor that downsamples browser sampleRate -> 16 kHz PCM16
// and emits 20-40 ms frames (512 samples @ 16 kHz = 32 ms) plus RMS level.

class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Int16Array(512);
    this._offset = 0;
    this._sampleAccum = 0;
    this._sampleCount = 0;
    this._phase = 0;
    this._rmsAccum = 0;
    this._rmsSamples = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];
    const ratio = sampleRate / 16000;

    for (let i = 0; i < channel.length; i++) {
      const s = channel[i];
      this._rmsAccum += s * s;
      this._rmsSamples += 1;

      this._sampleAccum += s;
      this._sampleCount += 1;
      this._phase += 1;

      if (this._phase >= ratio) {
        this._phase -= ratio;
        const avg = this._sampleAccum / this._sampleCount;
        this._sampleAccum = 0;
        this._sampleCount = 0;

        const clamped = Math.max(-1, Math.min(1, avg));
        this._buffer[this._offset++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;

        if (this._offset >= this._buffer.length) {
          const rms = Math.sqrt(this._rmsAccum / Math.max(1, this._rmsSamples));
          this._rmsAccum = 0;
          this._rmsSamples = 0;
          const out = this._buffer.slice(0);
          this.port.postMessage({ pcmBuffer: out.buffer, rms }, [out.buffer]);
          this._offset = 0;
        }
      }
    }

    return true;
  }
}

registerProcessor("pcm-capture-processor", PcmCaptureProcessor);

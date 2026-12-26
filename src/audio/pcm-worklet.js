// AudioWorkletProcessor: captures mono PCM and emits overlapping frames (N, hop N/4).
// Pure ES JavaScript (no TypeScript annotations) — loaded via `?raw` + Blob URL.

class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    this.frameSize = opts.fftSize || 8192;
    this.hopSize = opts.hopSize || Math.floor(this.frameSize / 4);
    this.buffer = new Float32Array(this.frameSize);
    this.writeIndex = 0;
    this.port.onmessage = (event) => {
      const data = event.data;
      if (data && data.type === 'config') {
        if (typeof data.fftSize === 'number' && data.fftSize > 0) {
          this.frameSize = data.fftSize;
          this.hopSize = data.hopSize || Math.floor(this.frameSize / 4);
          this.buffer = new Float32Array(this.frameSize);
          this.writeIndex = 0;
        }
      }
    };
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const channel = input[0];
    if (!channel || channel.length === 0) return true;

    const frameSize = this.frameSize;
    const hopSize = this.hopSize;
    const buf = this.buffer;
    let w = this.writeIndex;

    for (let i = 0; i < channel.length; i++) {
      buf[w++] = channel[i];
      if (w >= frameSize) {
        const frame = new Float32Array(buf);
        this.port.postMessage({ type: 'frame', pcm: frame }, [frame.buffer]);
        buf.copyWithin(0, hopSize);
        buf.fill(0, frameSize - hopSize);
        w = frameSize - hopSize;
      }
    }
    this.writeIndex = w;
    return true;
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor);


// Runs on the audio rendering thread. Send 20 ms packets without waiting for
// the page's React rendering or main-thread ScriptProcessor callbacks.
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frameSize = Math.round(sampleRate * 0.02);
    this.frame = new Float32Array(this.frameSize);
    this.offset = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    let cursor = 0;
    while (cursor < channel.length) {
      const count = Math.min(
        channel.length - cursor,
        this.frameSize - this.offset,
      );
      this.frame.set(channel.subarray(cursor, cursor + count), this.offset);
      cursor += count;
      this.offset += count;
      if (this.offset === this.frameSize) {
        const pcm = new ArrayBuffer(this.frameSize * 2);
        const view = new DataView(pcm);
        let squares = 0;
        for (let i = 0; i < this.frameSize; i++) {
          const value = Math.max(-1, Math.min(1, this.frame[i]));
          view.setInt16(i * 2, value < 0 ? value * 32768 : value * 32767, true);
          squares += value * value;
        }
        this.port.postMessage(
          { pcm, level: Math.min(1, Math.sqrt(squares / this.frameSize) * 4) },
          [pcm],
        );
        this.offset = 0;
      }
    }
    // The output remains silent; microphone audio must never play locally.
    return true;
  }
}
registerProcessor("pcm-capture", PcmCaptureProcessor);

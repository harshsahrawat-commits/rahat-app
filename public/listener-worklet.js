// The audio worklet behind Rahat's Speak control (lib/speech/listen.ts): it
// hands the page the microphone's samples as they arrive, gathered into
// blocks of 1,024 (64 ms at 16 kHz) so the page is not woken for every 128,
// and keeps nothing. A file of its own because a worklet is loaded by address,
// and one on Rahat's own address is what the page's script rule allows. It
// sits at the top of public/, not in a folder, because a top-level folder's
// name would be a web address no school could have (lib/school/reserved-slugs.ts).
const BLOCK = 1024;

class RahatListener extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(BLOCK);
    this.filled = 0;
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    let at = 0;
    while (at < channel.length) {
      const take = Math.min(channel.length - at, BLOCK - this.filled);
      this.block.set(channel.subarray(at, at + take), this.filled);
      this.filled += take;
      at += take;
      if (this.filled === BLOCK) {
        // Handed over, not copied: a fresh block is started for what comes next.
        this.port.postMessage(this.block, [this.block.buffer]);
        this.block = new Float32Array(BLOCK);
        this.filled = 0;
      }
    }
    return true;
  }
}
registerProcessor("rahat-listener", RahatListener);

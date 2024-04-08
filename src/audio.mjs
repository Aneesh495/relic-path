// All tones and envelopes are synthesized locally using Web Audio.
export class Sound {
  constructor() {
    this.enabled = false;
    this.context = null;
  }

  async toggle() {
    if (this.enabled) {
      this.enabled = false;
      return;
    }
    const Audio = globalThis.AudioContext;
    if (!Audio) return;
    this.context ??= new Audio();
    await this.context.resume();
    this.enabled = true;
    this.play('relic');
  }

  play(kind) {
    if (!this.enabled || !this.context) return;
    const notes = {coin:[659,880], turn:[220,277], handoff:[196,294,392], relic:[523,659,784], death:[190,130,78]}[kind];
    if (!notes) return;
    const {context} = this;
    for (const [index, hz] of notes.entries()) {
      const at = context.currentTime + index * .075;
      const oscillator = context.createOscillator();
      const volume = context.createGain();
      oscillator.type = kind === 'death' ? 'triangle' : 'sine';
      oscillator.frequency.value = hz;
      volume.gain.setValueAtTime(.0001,at);
      volume.gain.exponentialRampToValueAtTime(.06,at+.015);
      volume.gain.exponentialRampToValueAtTime(.0001,at+.19);
      oscillator.connect(volume).connect(context.destination);
      oscillator.onended = () => { oscillator.disconnect(); volume.disconnect(); };
      oscillator.start(at);
      oscillator.stop(at+.2);
    }
  }
}

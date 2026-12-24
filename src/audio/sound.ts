class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = false;
  private ambientGain: GainNode | null = null;
  private ambientNodes: OscillatorNode[] = [];

  get isEnabled() { return this.enabled; }

  toggle(force?: boolean): boolean {
    this.enabled = typeof force === 'boolean' ? force : !this.enabled;
    if (this.enabled) {
      this.ensureContext();
      this.startAmbient();
      this.chime('soft');
    } else {
      this.stopAmbient();
    }
    return this.enabled;
  }

  private ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  private startAmbient() {
    if (!this.ctx || this.ambientGain) return;
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    gain.connect(filter).connect(ctx.destination);
    const freqs = [65.41, 98.0, 130.81, 196.0];
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = 0.035;
      osc.connect(g).connect(gain);
      osc.start();
      this.ambientNodes.push(osc);
    }
    gain.gain.linearRampToValueAtTime(0.28, ctx.currentTime + 2.2);
    this.ambientGain = gain;
  }

  private stopAmbient() {
    if (!this.ctx || !this.ambientGain) return;
    const ctx = this.ctx;
    const g = this.ambientGain;
    const nodes = this.ambientNodes.slice();
    g.gain.cancelScheduledValues(ctx.currentTime);
    g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6);
    setTimeout(() => { nodes.forEach(n => { try { n.stop(); } catch { /* noop */ } }); try { g.disconnect(); } catch { /* noop */ } }, 700);
    this.ambientGain = null;
    this.ambientNodes = [];
  }

  chime(kind: 'soft' | 'apply' | 'success' | 'light' = 'apply') {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const notes = kind === 'success' ? [523.25, 659.25, 783.99] : kind === 'light' ? [392, 523.25] : kind === 'soft' ? [440, 659.25] : [587.33];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.075);
      gain.gain.setValueAtTime(0, now + i * 0.075);
      gain.gain.linearRampToValueAtTime(0.06, now + i * 0.075 + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.075 + 0.65);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.075);
      osc.stop(now + i * 0.075 + 0.7);
    });
  }
}

export const sound = new SoundEngine();

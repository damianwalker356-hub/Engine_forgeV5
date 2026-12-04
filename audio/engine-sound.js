const WORKLET_SOURCE = `
class EngineForgeSoundProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.rpm = 0;
    this.throttle = 0;
    this.running = false;
    this.cranking = false;
    this.intervals = [];
    this.cycleDeg = 720;
    this.turbo = false;
    this.angle = 0;
    this.eventIndex = 0;
    this.env = 0;
    this.turboPhase = 0;
    this.seed = 1;
    this.port.onmessage = (event) => Object.assign(this, event.data || {});
  }
  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296 - 0.5;
  }
  process(_, outputs) {
    const output = outputs[0][0];
    if (!output) return true;
    const rpm = Math.max(0, this.rpm);
    const active = this.running || this.cranking;
    const degreesPerSample = rpm * 6 / sampleRate;
    const intervalCount = this.intervals.length;
    for (let i = 0; i < output.length; i++) {
      if (active) {
        this.angle += degreesPerSample;
        if (this.angle >= this.cycleDeg) {
          this.angle -= this.cycleDeg;
          this.eventIndex = 0;
        }
        let cumulative = 0;
        for (let event = 0; event < intervalCount; event++) {
          cumulative += this.intervals[event];
          if (event === this.eventIndex && this.angle >= cumulative) {
            this.env += 0.22 + 0.72 * this.throttle;
            this.eventIndex = (this.eventIndex + 1) % intervalCount;
          }
        }
      }
      this.env *= 0.992;
      const firing = this.env * (0.35 + this.random() * 0.65);
      let signal = firing * 0.8;
      if (this.turbo && rpm > 120) {
        this.turboPhase += (900 + rpm * 0.18) / sampleRate;
        signal += Math.sin(this.turboPhase * Math.PI * 2) * this.throttle * 0.025;
      }
      output[i] = Math.tanh(signal);
    }
    if (outputs[0].length > 1) {
      for (let channel = 1; channel < outputs[0].length; channel++) {
        outputs[0][channel].set(output);
      }
    }
    return true;
  }
}
registerProcessor("engine-forge-sound", EngineForgeSoundProcessor);
`;

export class EngineSound {
  constructor() {
    this.context = null;
    this.node = null;
    this.gain = null;
    this.enabled = false;
  }

  async toggle() {
    if (!this.context) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) throw new Error("Web Audio is unavailable.");
      this.context = new AudioContextClass();
      const blob = new Blob([WORKLET_SOURCE], { type: "text/javascript" });
      const url = URL.createObjectURL(blob);
      try {
        await this.context.audioWorklet.addModule(url);
        this.node = new AudioWorkletNode(this.context, "engine-forge-sound", {
          outputChannelCount: [2],
        });
        this.gain = this.context.createGain();
        this.gain.gain.value = 0.16;
        this.node.connect(this.gain).connect(this.context.destination);
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    this.enabled = !this.enabled;
    if (this.enabled) await this.context.resume();
    else await this.context.suspend();
    return this.enabled;
  }

  update(telemetry, spec) {
    if (!this.enabled || !this.node) return;
    const cylinderCount = spec.cylinderCount || 1;
    const cycleDeg = spec.cycle === "2s" ? 360 : spec.cycle === "6s" ? 1080 : 720;
    const interval = cycleDeg / cylinderCount;
    this.node.port.postMessage({
      rpm: telemetry?.rpm || 0,
      throttle: spec.throttle || 0,
      running: (telemetry?.rpm || 0) > 180,
      cranking: spec.starterEnabled === true,
      intervals: Array.from({ length: cylinderCount }, () => interval),
      cycleDeg,
      turbo: spec.aspiration !== "na",
    });
  }

  async dispose() {
    if (this.context) await this.context.close();
  }
}

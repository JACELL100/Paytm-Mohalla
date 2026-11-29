"use client";

/**
 * In-app call with Mohalla Saathi: the browser talks to the call worker's `/web` WebSocket, which runs the
 * same voice agent as a phone call (backend/app/calling/web.py). Not WebRTC: one plain WebSocket with the
 * phone gateway's raw format, which survives venue NAT.
 *
 *   -> {"type":"start","mohallaCallId","token"}, then binary PCM16 mono 16 kHz (20 ms frames)
 *   <- binary PCM16 mono 16 kHz (played gapless, in order), {"type":"clear"} (barge-in: drop unplayed audio),
 *      {"type":"stop"} (agent ended: let queued audio finish), {"type":"error","reason"}
 *
 * Capture: getUserMedia (echoCancellation + noiseSuppression) -> AudioWorklet that box-filters and
 * decimates the context rate (44.1/48 kHz) to 16 kHz Int16 and posts 320-sample frames.
 * Playback: each chunk becomes an AudioBuffer (16 kHz; the browser resamples) scheduled right after the last.
 */

export type WebCallPhase = "connecting" | "live" | "ending" | "ended";
export type EndReason = "you" | "agent" | "dropped" | "error";

export interface WebCallHandlers {
  onPhase?: (p: WebCallPhase) => void;
  onEnd?: (reason: EndReason, detail?: string) => void;
}

const RATE = 16000;
const FRAME = 320; // 20 ms at 16 kHz
/** While the agent's voice plays, mic frames quieter than this are sent as silence (residual echo). */
const ECHO_GATE_RMS = 0.012;

const WORKLET = `
class Pcm16kCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / ${RATE};
    this.acc = 0; this.n = 0; this.phase = 0; this.sum = 0; this.i = 0;
    this.buf = new Int16Array(${FRAME});
    this.mute = false;
    this.port.onmessage = (e) => { if (e.data && 'mute' in e.data) this.mute = !!e.data.mute; };
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let k = 0; k < ch.length; k++) {
      this.acc += ch[k]; this.n++; this.phase += 1;
      if (this.phase >= this.ratio) {
        this.phase -= this.ratio;
        let v = this.mute ? 0 : this.acc / this.n;
        this.acc = 0; this.n = 0;
        v = v > 1 ? 1 : v < -1 ? -1 : v;
        this.sum += v * v;
        this.buf[this.i++] = v < 0 ? v * 0x8000 : v * 0x7fff;
        if (this.i === ${FRAME}) {
          const out = this.buf;
          this.port.postMessage({ pcm: out.buffer, rms: Math.sqrt(this.sum / ${FRAME}) }, [out.buffer]);
          this.buf = new Int16Array(${FRAME}); this.i = 0; this.sum = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('pcm16k-capture', Pcm16kCapture);
`;

export function webCallSupported() {
  return typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== "undefined" && typeof WebSocket !== "undefined";
}

export class WebCallClient {
  outAnalyser: AnalyserNode | null = null;
  micAnalyser: AnalyserNode | null = null;
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private ws: WebSocket | null = null;
  private out: GainNode | null = null;
  private sources = new Set<AudioBufferSourceNode>();
  private nextT = 0;
  private muted = false;
  private done = false;
  private agentStopped = false;
  private phase: WebCallPhase = "connecting";
  private endTimer: ReturnType<typeof setTimeout> | null = null;
  /** ms from start() to the first agent audio (opening line) */
  firstAudioMs: number | null = null;
  private t0 = 0;

  constructor(
    private url: string,
    private callId: string,
    private token: string,
    private h: WebCallHandlers = {},
  ) {}

  /** Call from a click handler (autoplay + mic permission need a user gesture). */
  async start() {
    this.t0 = performance.now();
    const ctx = new AudioContext({ latencyHint: "interactive" });
    this.ctx = ctx;
    void ctx.resume();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
    } catch (e) {
      this.fail("error", e instanceof Error && e.name === "NotAllowedError" ? "mic-denied" : "mic-failed");
      return;
    }
    if (this.done) return this.cleanup();
    const blob = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
    try {
      await ctx.audioWorklet.addModule(blob);
    } finally {
      URL.revokeObjectURL(blob);
    }
    if (this.done) return this.cleanup();

    const src = ctx.createMediaStreamSource(this.stream);
    const node = new AudioWorkletNode(ctx, "pcm16k-capture", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
    this.node = node;
    const mic = ctx.createAnalyser();
    mic.fftSize = 512;
    src.connect(mic);
    src.connect(node);
    const sink = ctx.createGain(); // keep the worklet pulled by the graph, silently
    sink.gain.value = 0;
    node.connect(sink).connect(ctx.destination);

    const out = ctx.createGain();
    const outA = ctx.createAnalyser();
    outA.fftSize = 512;
    out.connect(outA).connect(ctx.destination);
    this.out = out;
    this.outAnalyser = outA;
    this.micAnalyser = mic;

    const zero = new Int16Array(FRAME).buffer;
    node.port.onmessage = (e: MessageEvent<{ pcm: ArrayBuffer; rms: number }>) => {
      const ws = this.ws;
      if (!ws || ws.readyState !== WebSocket.OPEN || this.phase !== "live") return;
      const echoy = this.agentSpeaking(0.2) && e.data.rms < ECHO_GATE_RMS;
      ws.send(this.muted || echoy ? zero : e.data.pcm);
    };

    const ws = new WebSocket(this.url);
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "start", mohallaCallId: this.callId, token: this.token }));
      this.setPhase("live");
    };
    ws.onmessage = (ev) => {
      if (typeof ev.data === "string") {
        let m: { type?: string; reason?: string } = {};
        try {
          m = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (m.type === "clear") this.flush();
        else if (m.type === "stop") this.agentEnded();
        else if (m.type === "error") this.fail("error", m.reason);
        return;
      }
      this.play(ev.data as ArrayBuffer);
    };
    ws.onerror = () => {
      /* onclose follows */
    };
    ws.onclose = () => {
      if (this.done) return;
      if (this.agentStopped) return; // ending after the queued goodbye plays
      this.fail(this.phase === "connecting" ? "error" : "dropped", this.phase === "connecting" ? "connect-failed" : undefined);
    };
  }

  /** Is agent audio playing (or about to) right now? */
  agentSpeaking(tailS = 0) {
    return !!this.ctx && this.ctx.currentTime < this.nextT + tailS;
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.node?.port.postMessage({ mute: m });
  }

  /** The merchant pressed End. */
  hangup() {
    if (this.done) return;
    try {
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: "stop" }));
    } catch {
      /* ignore */
    }
    this.finish("you");
  }

  private play(buf: ArrayBuffer) {
    const ctx = this.ctx;
    if (!ctx || !this.out || buf.byteLength < 2) return;
    if (this.firstAudioMs == null) this.firstAudioMs = Math.round(performance.now() - this.t0);
    const pcm = new Int16Array(buf, 0, buf.byteLength >> 1);
    const f = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) f[i] = pcm[i] / 32768;
    const ab = ctx.createBuffer(1, f.length, RATE);
    ab.copyToChannel(f, 0);
    const s = ctx.createBufferSource();
    s.buffer = ab;
    s.connect(this.out);
    const at = Math.max(ctx.currentTime + 0.03, this.nextT);
    s.start(at);
    this.nextT = at + ab.duration;
    this.sources.add(s);
    s.onended = () => this.sources.delete(s);
  }

  private flush() {
    this.sources.forEach((s) => {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    });
    this.sources.clear();
    this.nextT = 0;
  }

  private agentEnded() {
    if (this.done || this.agentStopped) return;
    this.agentStopped = true;
    this.setPhase("ending");
    const left = this.ctx ? Math.max(0, this.nextT - this.ctx.currentTime) : 0;
    this.endTimer = setTimeout(() => this.finish("agent"), left * 1000 + 400);
  }

  private fail(reason: EndReason, detail?: string) {
    this.finish(reason, detail);
  }

  private finish(reason: EndReason, detail?: string) {
    if (this.done) return;
    this.done = true;
    this.setPhase("ended");
    this.cleanup();
    this.h.onEnd?.(reason, detail);
  }

  private setPhase(p: WebCallPhase) {
    if (this.phase === p) return;
    this.phase = p;
    this.h.onPhase?.(p);
  }

  private cleanup() {
    if (this.endTimer) clearTimeout(this.endTimer);
    this.flush();
    try {
      this.ws?.close();
    } catch {
      /* ignore */
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    if (this.node) this.node.port.onmessage = null;
    void this.ctx?.close().catch(() => {});
    this.ws = null;
    this.stream = null;
    this.node = null;
    this.ctx = null;
  }
}

/** A soft Indian-style ring (two 400 Hz bursts) from WebAudio; silent if audio isn't allowed yet. */
export function startRingtone(): () => void {
  if (typeof window === "undefined") return () => {};
  let ctx: AudioContext | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  try {
    ctx = new AudioContext();
    const c = ctx;
    const burst = (at: number) => {
      const o = c.createOscillator();
      const o2 = c.createOscillator();
      const g = c.createGain();
      o.frequency.value = 400;
      o2.frequency.value = 450;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.06, at + 0.03);
      g.gain.setValueAtTime(0.06, at + 0.37);
      g.gain.linearRampToValueAtTime(0, at + 0.4);
      o.connect(g);
      o2.connect(g);
      g.connect(c.destination);
      o.start(at);
      o2.start(at);
      o.stop(at + 0.42);
      o2.stop(at + 0.42);
    };
    const ring = () => {
      if (c.state !== "running") void c.resume().catch(() => {});
      const t = c.currentTime + 0.05;
      burst(t);
      burst(t + 0.6);
    };
    ring();
    timer = setInterval(ring, 2600);
  } catch {
    /* no audio */
  }
  try {
    navigator.vibrate?.([400, 200, 400, 1600]);
  } catch {
    /* ignore */
  }
  return () => {
    if (timer) clearInterval(timer);
    void ctx?.close().catch(() => {});
    try {
      navigator.vibrate?.(0);
    } catch {
      /* ignore */
    }
  };
}

import type { Point } from "./court";
import { attributeHit, guessWinner, swingHits } from "./analysis";
import type { Hit } from "./model";
import type { PlayerId, Side } from "./scoring";
import type { FrameSample } from "./tracking";

export type LiveRally = {
  start: number;
  end: number;
  hits: Hit[];
  guess: Side | null;
  confidence: number;
  reason: string;
};

/** Watches live frames and audio hits and reports when a rally ends. */
export class LiveRallyDetector {
  frames: FrameSample[] = [];
  hits: number[] = [];
  private start: number | null = null;
  private lastActive = 0;
  private baseline = 0.5;
  private lastPos = new Map<PlayerId, { t: number; p: Point }>();
  private activity = 0;

  constructor(private toCourt: (p: Point) => Point) {}

  private quietUntil = 0;

  reset(t: number) {
    this.start = null;
    this.quietUntil = t + 1.5;
  }

  get inRally(): boolean {
    return this.start !== null;
  }

  addHit(t: number) {
    const last = this.hits[this.hits.length - 1];
    if (last !== undefined && t - last < 0.35) return;
    this.hits.push(t);
  }

  push(frame: FrameSample, homeNear: boolean): LiveRally | null {
    this.frames.push(frame);
    if (this.frames.length > 600) this.frames.splice(0, this.frames.length - 600);

    let speed = 0;
    let n = 0;
    for (const p of frame.players) {
      const prev = this.lastPos.get(p.player);
      if (prev && frame.t > prev.t && frame.t - prev.t < 1.5) {
        speed += Math.min(8, Math.hypot(p.court.x - prev.p.x, p.court.y - prev.p.y) / (frame.t - prev.t));
        n += 1;
      }
      this.lastPos.set(p.player, { t: frame.t, p: p.court });
    }
    const current = n ? speed / n : 0;
    this.activity = this.activity * 0.6 + current * 0.4;
    if (this.start === null) this.baseline = this.baseline * 0.97 + current * 0.03;

    if (frame.t < this.quietUntil) return null;
    const recentHits = this.hits.filter((h) => h > Math.max(frame.t - 3, this.quietUntil));
    const moving = this.activity > Math.max(1.1, this.baseline * 1.6);
    const active = recentHits.length >= 2 || (moving && (this.hits.length === 0 || recentHits.length >= 1));

    if (active) {
      if (this.start === null) this.start = recentHits[0] ?? frame.t;
      this.lastActive = frame.t;
      return null;
    }
    if (this.start !== null && frame.t - this.lastActive > 2.5) {
      const start = this.start;
      const end = this.lastActive;
      this.start = null;
      if (end - start < 1.5) return null;
      return this.finish(start, end, homeNear);
    }
    return null;
  }

  private finish(start: number, end: number, homeNear: boolean): LiveRally {
    let times = this.hits.filter((h) => h >= start - 0.2 && h <= end);
    if (times.length === 0) times = swingHits(this.frames, start, end);
    let previous: PlayerId | null = null;
    const hits = times.map((t) => {
      const hit = attributeHit(this.frames, t, homeNear, previous);
      if (hit.player) previous = hit.player;
      return hit;
    });
    return { start, end, hits, ...guessWinner(this.frames, { start, end, hits }, null, homeNear, this.toCourt) };
  }

  /** The side that appears to have served a rally. */
  serverOf(rally: LiveRally): Side | null {
    const first = rally.hits.find((h) => h.player);
    if (!first?.player || first.t - rally.start > 1.5) return null;
    return first.player.startsWith("home") ? "home" : "away";
  }
}

/** Listens to a live audio stream and calls back on sharp impacts. */
export class LiveHitListener {
  private ctx: AudioContext;
  private timer: ReturnType<typeof setInterval>;
  private floor = 0.002;
  private last = 0;

  constructor(stream: MediaStream, onHit: () => void) {
    this.ctx = new AudioContext();
    const source = this.ctx.createMediaStreamSource(stream);
    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 1500;
    const analyser = this.ctx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(filter).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    this.timer = setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      const e = Math.sqrt(sum / buf.length);
      const now = performance.now();
      if (e > Math.max(this.floor * 4, 0.004) && now - this.last > 350) {
        this.last = now;
        onHit();
      }
      this.floor = this.floor * 0.98 + Math.min(e, this.floor * 3 + 0.002) * 0.02;
    }, 10);
  }

  stop() {
    clearInterval(this.timer);
    void this.ctx.close();
  }
}

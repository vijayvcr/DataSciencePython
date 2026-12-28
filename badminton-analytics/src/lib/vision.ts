import type { ObjectDetector, PoseLandmarker } from "@mediapipe/tasks-vision";
import { COURT_CORNERS, COURT_LENGTH, COURT_WIDTH, NET_Y, homography, project, type Corners, type Homography, type Point } from "./court";
import type { MatchFormat } from "./scoring";
import { PlayerTracker, onCourt, type Box, type Detection, type FrameSample, type PoseFeatures } from "./tracking";

type Models = { detector: ObjectDetector; pose: PoseLandmarker | null };

let modelsPromise: Promise<Models> | null = null;

export function loadModels(): Promise<Models> {
  modelsPromise ??= (async () => {
    const { FilesetResolver, ObjectDetector, PoseLandmarker } = await import("@mediapipe/tasks-vision");
    // MediaPipe writes routine status lines to console.error.
    const logError = console.error;
    console.error = (...args: unknown[]) => {
      if (typeof args[0] === "string" && /^(INFO|W\d{4}|I\d{4})/.test(args[0])) return;
      logError(...args);
    };
    const inWorker = typeof document === "undefined";
    if (inWorker) (self as unknown as { import: (u: string) => Promise<unknown> }).import = (u) => import(/* webpackIgnore: true */ /* turbopackIgnore: true */ u);
    const fileset = await FilesetResolver.forVisionTasks("/vision");
    const detector = await ObjectDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: "/models/person-detector.tflite", delegate: "CPU" },
      runningMode: "IMAGE",
      categoryAllowlist: ["person"],
      scoreThreshold: 0.25,
      maxResults: 12,
    });
    let pose: PoseLandmarker | null = null;
    try {
      pose = await PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: "/models/pose.task", delegate: "CPU" },
        runningMode: "IMAGE",
        numPoses: 1,
        minPoseDetectionConfidence: 0.3,
        minPosePresenceConfidence: 0.3,
      });
    } catch {
      pose = null;
    }
    return { detector, pose };
  })().catch((error: unknown) => {
    modelsPromise = null;
    throw error;
  });
  return modelsPromise;
}

type Surface = OffscreenCanvas;
type Ctx = OffscreenCanvasRenderingContext2D;

function canvas(w: number, h: number): [Surface, Ctx] {
  const c = new OffscreenCanvas(w, h);
  return [c, c.getContext("2d", { willReadFrequently: true })!];
}

export function poseFeatures(landmarks: { x: number; y: number }[], aspect: number): PoseFeatures | undefined {
  const at = (i: number) => ({ x: landmarks[i].x * aspect, y: landmarks[i].y });
  const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const shoulders = mid(at(11), at(12));
  const hips = mid(at(23), at(24));
  const torso = Math.hypot(shoulders.x - hips.x, shoulders.y - hips.y);
  if (torso < 0.02) return undefined;
  const rel = (p: Point) => ({ x: (p.x - shoulders.x) / torso, y: (p.y - shoulders.y) / torso });
  const lw = at(15);
  const rw = at(16);
  const top = Math.min(lw.y, rw.y);
  const head = at(0);
  const angle = (h: Point, k: Point, a: Point) => {
    const v1 = { x: h.x - k.x, y: h.y - k.y };
    const v2 = { x: a.x - k.x, y: a.y - k.y };
    const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1);
    return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
  };
  return {
    leftWrist: rel(lw),
    rightWrist: rel(rw),
    wristAboveHead: (head.y - top) / torso,
    wristAboveHip: (hips.y - top) / torso,
    kneeBend: Math.min(angle(at(23), at(25), at(27)), angle(at(24), at(26), at(28))),
  };
}

/** Turns video frames into tracked player positions on the court. */
export class FrameAnalyzer {
  private tracker: PlayerTracker;
  private toCourtH: Homography;
  private toImageH: Homography;
  private aspect: number;
  private frame: Surface;
  private ctx: Ctx;
  private crop: Surface;
  private cropCtx: Ctx;
  private small: Ctx;
  private prevGray: Uint8Array | null = null;
  private prev2Gray: Uint8Array | null = null;
  private regions: Box[];
  private poseCursor = 0;
  private frameIndex = 0;
  private lastFar: { box: Box; score: number }[] = [];

  constructor(
    private models: Models,
    corners: Corners,
    format: MatchFormat,
    aspect: number,
  ) {
    this.tracker = new PlayerTracker(format);
    const h = homography(corners, COURT_CORNERS);
    const back = homography(COURT_CORNERS, corners);
    if (!h || !back) throw new Error("Court corners are not valid");
    this.toCourtH = h;
    this.toImageH = back;
    this.aspect = aspect;
    const width = 960;
    [this.frame, this.ctx] = canvas(width, Math.round(width / aspect));
    [this.crop, this.cropCtx] = canvas(320, 320);
    [, this.small] = canvas(160, Math.round(160 / aspect));

    // The far half is small in the frame, so it gets its own zoomed pass.
    const farPts = [
      { x: -1, y: NET_Y },
      { x: COURT_WIDTH + 1, y: NET_Y },
      { x: COURT_WIDTH + 1, y: COURT_LENGTH + 1 },
      { x: -1, y: COURT_LENGTH + 1 },
    ].map((p) => project(back, p));
    const xs = farPts.map((p) => p.x);
    const ys = farPts.map((p) => p.y);
    const x0 = Math.max(0, Math.min(...xs) - 0.04);
    const x1 = Math.min(1, Math.max(...xs) + 0.04);
    const y1 = Math.min(1, Math.max(...ys) + 0.03);
    const y0 = Math.max(0, Math.min(...ys) - 0.28);
    this.regions = [{ x: 0, y: 0, w: 1, h: 1 }];
    if (x1 - x0 > 0.1 && y1 - y0 > 0.1 && x1 - x0 < 0.85) this.regions.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  }

  toCourt = (p: Point) => project(this.toCourtH, p);

  private detect(region: Box): { box: Box; score: number }[] {
    const W = this.frame.width;
    const H = this.frame.height;
    const full = region.w === 1 && region.h === 1;
    let source: Surface = this.frame;
    if (!full) {
      this.cropCtx.drawImage(this.frame, region.x * W, region.y * H, region.w * W, region.h * H, 0, 0, 320, 320);
      source = this.crop;
    }
    const result = this.models.detector.detect(source);
    return result.detections.flatMap((d) => {
      const b = d.boundingBox;
      if (!b) return [];
      return [
        {
          score: d.categories[0]?.score ?? 0,
          box: {
            x: region.x + (b.originX / source.width) * region.w,
            y: region.y + (b.originY / source.height) * region.h,
            w: (b.width / source.width) * region.w,
            h: (b.height / source.height) * region.h,
          },
        },
      ];
    });
  }

  private color(box: Box): number[] {
    const W = this.frame.width;
    const H = this.frame.height;
    const x = Math.max(0, Math.floor((box.x + box.w * 0.3) * W));
    const y = Math.max(0, Math.floor((box.y + box.h * 0.2) * H));
    const w = Math.max(1, Math.min(W - x, Math.floor(box.w * 0.4 * W)));
    const h = Math.max(1, Math.min(H - y, Math.floor(box.h * 0.3 * H)));
    if (w <= 0 || h <= 0) return [];
    const data = this.ctx.getImageData(x, y, w, h).data;
    const hist = new Array<number>(27).fill(0);
    let n = 0;
    for (let i = 0; i < data.length; i += 16) {
      const bin = Math.floor(data[i] / 86) * 9 + Math.floor(data[i + 1] / 86) * 3 + Math.floor(data[i + 2] / 86);
      hist[bin] += 1;
      n += 1;
    }
    return hist.map((v) => v / Math.max(1, n));
  }

  private motion(): { motion: number; shuttle: Point | null } {
    const c = this.small.canvas;
    this.small.drawImage(this.frame, 0, 0, c.width, c.height);
    const data = this.small.getImageData(0, 0, c.width, c.height).data;
    const gray = new Uint8Array(c.width * c.height);
    for (let i = 0; i < gray.length; i += 1) gray[i] = (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3;
    let motion = 0;
    let shuttle: Point | null = null;
    if (this.prevGray && this.prev2Gray) {
      let changed = 0;
      let bestScore = 0;
      for (let y = 2; y < c.height - 2; y += 1) {
        for (let x = 2; x < c.width - 2; x += 1) {
          const i = y * c.width + x;
          const d1 = Math.abs(gray[i] - this.prevGray[i]);
          if (d1 > 25) changed += 1;
          // A shuttle candidate is a small bright spot that moved in both recent frames.
          if (gray[i] > 190 && gray[i] - this.prevGray[i] > 40 && gray[i] - this.prev2Gray[i] > 40) {
            const around = (gray[i - 2] + gray[i + 2] + gray[i - 2 * c.width] + gray[i + 2 * c.width]) / 4;
            const contrast = gray[i] - around;
            if (contrast > 35 && contrast > bestScore) {
              bestScore = contrast;
              shuttle = { x: x / c.width, y: y / c.height };
            }
          }
        }
      }
      motion = changed / gray.length;
      if (motion > 0.2) shuttle = null;
    }
    this.prev2Gray = this.prevGray;
    this.prevGray = gray;
    return { motion, shuttle };
  }

  private pose(box: Box): PoseFeatures | undefined {
    if (!this.models.pose) return undefined;
    const W = this.frame.width;
    const H = this.frame.height;
    const side = Math.max(box.w * W, box.h * H) * 1.3;
    const cx = (box.x + box.w / 2) * W;
    const cy = (box.y + box.h / 2) * H;
    this.cropCtx.fillStyle = "#000";
    this.cropCtx.fillRect(0, 0, 320, 320);
    this.cropCtx.drawImage(this.frame, cx - side / 2, cy - side / 2, side, side, 0, 0, 320, 320);
    const result = this.models.pose.detect(this.crop);
    const landmarks = result.landmarks[0];
    return landmarks ? poseFeatures(landmarks, 1) : undefined;
  }

  analyze(video: CanvasImageSource, t: number, homeNear: boolean, poseBudget: number): FrameSample {
    this.ctx.drawImage(video, 0, 0, this.frame.width, this.frame.height);
    const { motion, shuttle } = this.motion();
    const detections: Detection[] = [];
    const raw = this.detect(this.regions[0]);
    if (this.regions[1]) {
      // Refresh the zoomed far-court pass on alternate frames to save time.
      if (this.frameIndex % 2 === 0) this.lastFar = this.detect(this.regions[1]);
      raw.push(...this.lastFar);
    }
    this.frameIndex += 1;
    for (const d of raw) {
      if (d.box.h < 0.04) continue;
      const court = this.toCourt({ x: d.box.x + d.box.w / 2, y: d.box.y + d.box.h });
      if (!onCourt(court)) continue;
      // Reject boxes whose height is implausible for a person standing at that spot.
      const a = project(this.toImageH, { x: court.x - 0.5, y: court.y });
      const b = project(this.toImageH, { x: court.x + 0.5, y: court.y });
      const metre = Math.hypot((a.x - b.x) * this.aspect, a.y - b.y);
      const heightM = d.box.h / Math.max(1e-4, metre);
      if (heightM < 0.6 || heightM > 5) continue;
      detections.push({ ...d, court, color: this.color(d.box) });
    }
    const players = this.tracker.update(t, detections, homeNear);
    if (poseBudget > 0 && players.length > 0) {
      const count = Math.min(poseBudget, players.length);
      for (let i = 0; i < count; i += 1) {
        const p = players[(this.poseCursor + i) % players.length];
        p.pose = this.pose(p.box);
      }
      this.poseCursor += count;
    }
    const inside = shuttle && players.some((p) => shuttle.x > p.box.x && shuttle.x < p.box.x + p.box.w && shuttle.y > p.box.y && shuttle.y < p.box.y + p.box.h);
    return { t, players, motion, shuttle: inside ? null : shuttle };
  }
}

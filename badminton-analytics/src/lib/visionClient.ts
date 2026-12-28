import { COURT_CORNERS, homography, project, type Corners, type Point } from "./court";
import type { MatchFormat } from "./scoring";
import type { FrameSample } from "./tracking";

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./vision.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    if (e.data.error) p.reject(new Error(e.data.error));
    else p.resolve(e.data.result);
  };
  worker.onerror = (e) => {
    for (const p of pending.values()) p.reject(new Error(e.message || "Vision worker failed"));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

function call<T>(message: Record<string, unknown>, transfer: Transferable[] = []): Promise<T> {
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    getWorker().postMessage({ ...message, id }, transfer);
  });
}

export function preloadVision(): Promise<unknown> {
  return call({ type: "load" });
}

/** Runs player tracking in a background worker so the interface stays responsive. */
export class VisionSession {
  private constructor(private h: number[]) {}

  static async start(corners: Corners, format: MatchFormat, aspect: number): Promise<VisionSession> {
    const h = homography(corners, COURT_CORNERS);
    if (!h) throw new Error("Court corners are not valid");
    await call({ type: "start", corners, format, aspect });
    return new VisionSession(h);
  }

  toCourt = (p: Point) => project(this.h, p);

  async analyze(video: HTMLVideoElement, t: number, homeNear: boolean, poseBudget: number): Promise<FrameSample> {
    const width = Math.min(960, video.videoWidth);
    const height = Math.round((width * video.videoHeight) / video.videoWidth);
    const bitmap = await createImageBitmap(video, { resizeWidth: width, resizeHeight: height });
    return call<FrameSample>({ type: "frame", bitmap, t, homeNear, poseBudget }, [bitmap]);
  }
}

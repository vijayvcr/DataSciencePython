import type { Corners } from "./court";
import type { MatchFormat } from "./scoring";
import { FrameAnalyzer, loadModels } from "./vision";

type Request =
  | { id: number; type: "load" }
  | { id: number; type: "start"; corners: Corners; format: MatchFormat; aspect: number }
  | { id: number; type: "frame"; bitmap: ImageBitmap; t: number; homeNear: boolean; poseBudget: number };

let analyzer: FrameAnalyzer | null = null;
let queue = Promise.resolve();

async function handle(req: Request): Promise<unknown> {
  if (req.type === "load") {
    await loadModels();
    return true;
  }
  if (req.type === "start") {
    analyzer = new FrameAnalyzer(await loadModels(), req.corners, req.format, req.aspect);
    return true;
  }
  try {
    if (!analyzer) throw new Error("Analyzer not started");
    return analyzer.analyze(req.bitmap, req.t, req.homeNear, req.poseBudget);
  } finally {
    req.bitmap.close();
  }
}

self.onmessage = (event: MessageEvent<Request>) => {
  const req = event.data;
  queue = queue.then(async () => {
    try {
      self.postMessage({ id: req.id, result: await handle(req) });
    } catch (error) {
      self.postMessage({ id: req.id, error: error instanceof Error ? error.message : String(error) });
    }
  });
};

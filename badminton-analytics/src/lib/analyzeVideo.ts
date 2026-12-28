import { analyzeFrames, endLookup } from "./analysis";
import { detectHits } from "./audio";
import type { Analysis, MatchSetup, PointEvent } from "./model";
import type { FrameSample } from "./tracking";
import { VisionSession, preloadVision } from "./visionClient";

export type Progress = { stage: string; fraction: number };

function once(target: EventTarget, event: string, timeout = 15000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("The video could not be read")), timeout);
    target.addEventListener(
      event,
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
    target.addEventListener(
      "error",
      () => {
        clearTimeout(timer);
        reject(new Error("This video format is not supported by your browser"));
      },
      { once: true },
    );
  });
}

/** Browser recordings often lack a duration header; seeking far ahead makes the browser compute it. */
export async function videoDuration(video: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(video.duration) && video.duration > 0) return video.duration;
  const done = once(video, "durationchange");
  video.currentTime = 1e7;
  await done.catch(() => undefined);
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  const back = once(video, "seeked");
  video.currentTime = 0;
  await back.catch(() => undefined);
  return duration;
}

export async function loadVideo(blob: Blob): Promise<{ video: HTMLVideoElement; url: string; duration: number }> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  const ready = once(video, "loadeddata");
  video.src = url;
  try {
    await ready;
    const duration = await videoDuration(video);
    if (!duration || !video.videoWidth) throw new Error("This video could not be read");
    return { video, url, duration };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

export async function audioHits(blob: Blob): Promise<{ hits: number[]; hasAudio: boolean }> {
  if (blob.size > 600 * 1024 * 1024) return { hits: [], hasAudio: false };
  const Ctx = window.OfflineAudioContext;
  if (!Ctx) return { hits: [], hasAudio: false };
  try {
    const ctx = new Ctx(1, 1, 16000);
    const buffer = await ctx.decodeAudioData(await blob.arrayBuffer());
    const data = buffer.getChannelData(0);
    let peak = 0;
    for (let i = 0; i < data.length; i += 97) peak = Math.max(peak, Math.abs(data[i]));
    if (peak < 0.01) return { hits: [], hasAudio: false };
    return { hits: detectHits(data, buffer.sampleRate), hasAudio: true };
  } catch {
    return { hits: [], hasAudio: false };
  }
}

/** Runs the full post-match analysis over a recorded video. */
export async function analyzeVideo(
  blob: Blob,
  setup: MatchSetup,
  points: PointEvent[],
  onProgress: (p: Progress) => void,
  signal?: AbortSignal,
): Promise<Analysis> {
  onProgress({ stage: "Loading player detection", fraction: 0 });
  await preloadVision();
  onProgress({ stage: "Listening for racket hits", fraction: 0.02 });
  const audio = await audioHits(blob);
  const { video, url, duration } = await loadVideo(blob);
  try {
    const analyzer = await VisionSession.start(setup.corners, setup.format, video.videoWidth / video.videoHeight);
    const homeNearAt = endLookup(setup, points);
    const frames: FrameSample[] = [];
    const players = setup.format === "doubles" ? 4 : 2;
    let interval = Math.max(0.4, duration / 1500);
    const started = performance.now();
    // Aim to finish in about half the recording's length, capped at three minutes.
    const budgetMs = Math.min(180_000, Math.max(20_000, duration * 500));
    let hitIndex = 0;

    // Step through the recording by playing it and pausing on each sample.
    video.playbackRate = 4;
    await video.play();
    let next = 0;
    let lastSeen = -1;
    let stalled = 0;
    while (!video.ended && video.currentTime < duration - 0.05) {
      if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
      if (video.currentTime >= next) {
        video.pause();
        const t = video.currentTime;
        while (hitIndex < audio.hits.length && audio.hits[hitIndex] < t - interval) hitIndex += 1;
        const nearHit = audio.hasAudio
          ? hitIndex < audio.hits.length && audio.hits[hitIndex] <= t + interval / 2 && frames.length % 2 === 0
          : frames.length % 2 === 0;
        frames.push(await analyzer.analyze(video, t, homeNearAt(t), nearHit ? players : 0));
        if (frames.length % 6 === 0) {
          const perFrame = (performance.now() - started) / frames.length;
          interval = Math.max(interval, Math.min(2, (duration * perFrame) / budgetMs));
        }
        next = t + interval;
        onProgress({ stage: "Tracking players and shots", fraction: 0.05 + 0.9 * (t / duration) });
        await video.play().catch(() => undefined);
      } else {
        await new Promise((r) => setTimeout(r, 5));
        stalled = video.currentTime === lastSeen ? stalled + 1 : 0;
        lastSeen = video.currentTime;
        if (stalled > 400) break;
      }
      if (video.paused && !video.ended) await video.play();
    }
    onProgress({ stage: "Building your report", fraction: 0.97 });
    return analyzeFrames({ setup, frames, audioHits: audio.hits, hasAudio: audio.hasAudio, points, duration, toCourt: analyzer.toCourt });
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

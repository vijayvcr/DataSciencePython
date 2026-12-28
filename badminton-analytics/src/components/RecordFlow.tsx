"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CourtOverlay } from "@/components/CourtOverlay";
import { Scoreboard } from "@/components/Scoreboard";
import { Shell } from "@/components/Shell";
import { analyzeVideo, audioHits, loadVideo, type Progress } from "@/lib/analyzeVideo";
import { api, clock } from "@/lib/client";
import { DEFAULT_CORNERS, validCorners, type Corners } from "@/lib/court";
import { LiveHitListener, LiveRallyDetector, type LiveRally } from "@/lib/live";
import { teamName, type Analysis, type MatchSetup, type PointEvent, type Recording } from "@/lib/model";
import { playersFor, replayScore, type MatchFormat, type PlayerId, type Rules, type Side } from "@/lib/scoring";
import type { FrameSample } from "@/lib/tracking";
import { deleteVideo, getVideo, moveVideo, putChunk } from "@/lib/videoStore";
import { VisionSession, preloadVision } from "@/lib/visionClient";

type Stage = "setup" | "calibrate" | "live" | "analyzing" | "failed";

const DEFAULT_NAMES: Record<PlayerId, string> = { home0: "Me", home1: "Partner", away0: "Opponent", away1: "Opponent 2" };

function pickMime(): string {
  for (const type of ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"]) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

export function RecordFlow() {
  const router = useRouter();
  const params = useSearchParams();
  const [source, setSource] = useState<"camera" | "upload">(params.get("source") === "upload" ? "upload" : "camera");
  const [stage, setStage] = useState<Stage>("setup");
  const [format, setFormat] = useState<MatchFormat>("singles");
  const [rules, setRules] = useState<Rules>(21);
  const [names, setNames] = useState<Record<PlayerId, string>>(DEFAULT_NAMES);
  const [firstServer, setFirstServer] = useState<Side>("home");
  const [homeStartsNear, setHomeStartsNear] = useState(true);
  const [venue, setVenue] = useState("");
  const [corners, setCorners] = useState<Corners>(DEFAULT_CORNERS);
  const [file, setFile] = useState<File | null>(null);
  const [aspect, setAspect] = useState(16 / 9);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [points, setPoints] = useState<PointEvent[]>([]);
  const [autoScore, setAutoScore] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [frame, setFrame] = useState<FrameSample | null>(null);
  const [inRally, setInRally] = useState(false);
  const [paused, setPaused] = useState(false);
  const [lastRally, setLastRally] = useState<LiveRally | null>(null);
  const [visionStatus, setVisionStatus] = useState("Loading player detection…");
  const [progress, setProgress] = useState<Progress>({ stage: "", fraction: 0 });

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileUrlRef = useRef<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const writesRef = useRef<Promise<void>>(Promise.resolve());
  const sessionRef = useRef("");
  const startRef = useRef(0);
  const pointsRef = useRef<PointEvent[]>([]);
  const autoRef = useRef(true);
  const loopRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listenerRef = useRef<LiveHitListener | null>(null);
  const wakeRef = useRef<WakeLockSentinel | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const analysisRef = useRef<Analysis | null>(null);
  const pendingAutoRef = useRef<number | null>(null);
  const runningRef = useRef(false);
  const detectorRef = useRef<LiveRallyDetector | null>(null);

  const setup: MatchSetup = useMemo(() => {
    const players: MatchSetup["players"] = {};
    for (const id of playersFor(format)) players[id] = names[id].trim() || DEFAULT_NAMES[id];
    return { format, rules, players, firstServer, homeStartsNear, corners, venue: venue.trim() };
  }, [format, rules, names, firstServer, homeStartsNear, corners, venue]);

  const score = useMemo(() => replayScore(setup, points.map((p) => p.winner)), [setup, points]);

  const now = useCallback(() => {
    if (source === "upload") return videoRef.current?.currentTime ?? 0;
    return (performance.now() - startRef.current) / 1000;
  }, [source]);

  const updatePoints = useCallback((next: PointEvent[]) => {
    pointsRef.current = next;
    setPoints(next);
  }, []);

  const releaseCamera = useCallback(() => {
    runningRef.current = false;
    if (loopRef.current) clearTimeout(loopRef.current);
    listenerRef.current?.stop();
    listenerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    void wakeRef.current?.release().catch(() => undefined);
    wakeRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      releaseCamera();
      abortRef.current?.abort();
      if (fileUrlRef.current) URL.revokeObjectURL(fileUrlRef.current);
    };
  }, [releaseCamera]);

  useEffect(() => {
    autoRef.current = autoScore;
  }, [autoScore]);

  // Attach the chosen source once the video element for calibration or live play is mounted.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || (stage !== "calibrate" && stage !== "live")) return;
    if (streamRef.current && video.srcObject !== streamRef.current) {
      video.srcObject = streamRef.current;
      void video.play().catch(() => undefined);
    } else if (fileUrlRef.current && video.src !== fileUrlRef.current) {
      video.src = fileUrlRef.current;
      video.currentTime = 0.1;
    }
  }, [stage]);

  async function prepare() {
    setError("");
    setBusy(true);
    void preloadVision().catch(() => undefined);
    try {
      if (source === "camera") {
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
          throw new Error("This browser cannot record video. Upload a video instead.");
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        }).catch(() =>
          navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } }),
        );
        streamRef.current = stream;
        const s = stream.getVideoTracks()[0].getSettings();
        if (s.width && s.height) setAspect(s.width / s.height);
      } else {
        if (!file) throw new Error("Choose a video file first.");
        const loaded = await loadVideo(file);
        setAspect(loaded.video.videoWidth / loaded.video.videoHeight);
        loaded.video.removeAttribute("src");
        fileUrlRef.current = loaded.url;
      }
      setStage("calibrate");
    } catch (e) {
      const message = e instanceof DOMException && e.name === "NotAllowedError" ? "Camera access was blocked. Allow the camera or upload a video." : e instanceof Error ? e.message : "Could not open the video";
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  const award = useCallback(
    (winner: Side, src: PointEvent["source"] = "manual", confidence?: number, at?: number) => {
      const current = pointsRef.current;
      if (replayScore(setup, current.map((p) => p.winner)).winner) return;
      const t = Math.round((at ?? now()) * 100) / 100;
      updatePoints([...current, { t, winner, source: src, ...(confidence !== undefined ? { confidence } : {}) }]);
      if (src === "manual") {
        detectorRef.current?.reset(t);
        pendingAutoRef.current = null;
      }
    },
    [now, setup, updatePoints],
  );

  const undo = useCallback(() => {
    pendingAutoRef.current = null;
    detectorRef.current?.reset(now());
    updatePoints(pointsRef.current.slice(0, -1));
  }, [now, updatePoints]);

  useEffect(() => {
    if (stage !== "live") return;
    const timer = setInterval(() => setElapsed(now()), 500);
    return () => clearInterval(timer);
  }, [stage, now]);

  useEffect(() => {
    if (stage !== "live") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowLeft") award("home");
      if (e.key === "ArrowRight") award("away");
      if (e.key === "Backspace") undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stage, award, undo]);

  function onRally(rally: LiveRally, detector: LiveRallyDetector) {
    setLastRally(rally);
    if (!autoRef.current) return;
    // The side serving this rally won the previous one, so use it to check the last automatic point.
    const prevIndex = pendingAutoRef.current;
    const server = detector.serverOf(rally);
    const current = pointsRef.current;
    if (prevIndex !== null && server && current[prevIndex]?.source === "auto" && current[prevIndex].winner !== server) {
      const fixed = current.map((p, i) => (i === prevIndex ? { ...p, winner: server, confidence: 0.6 } : p));
      updatePoints(fixed);
    }
    const alreadyScored = pointsRef.current.some((p) => p.t >= rally.start);
    if (alreadyScored || !rally.guess) {
      pendingAutoRef.current = null;
      return;
    }
    award(rally.guess, "auto", rally.confidence, rally.end + 0.5);
    pendingAutoRef.current = pointsRef.current.length - 1;
  }

  async function startLive() {
    setError("");
    if (!validCorners(corners)) {
      setError("Drag the four corners onto the outside corners of the court.");
      return;
    }
    sessionRef.current = `draft-${Date.now()}`;
    updatePoints([]);
    if (source === "camera" && streamRef.current) {
      const mimeType = pickMime();
      const recorder = new MediaRecorder(streamRef.current, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 2_500_000 });
      let index = 0;
      const session = sessionRef.current;
      recorder.ondataavailable = (e) => {
        if (e.data.size === 0) return;
        const i = index++;
        writesRef.current = writesRef.current
          .then(() => putChunk(session, i, e.data))
          .catch(() => setError("Could not store the recording. Your device may be out of space."));
      };
      recorder.start(2000);
      recorderRef.current = recorder;
      startRef.current = performance.now();
      navigator.wakeLock?.request("screen").then((w) => (wakeRef.current = w)).catch(() => undefined);
    }
    setStage("live");
    runningRef.current = true;
    setTimeout(() => void runLoop(), 50);
  }

  async function runLoop() {
    const video = videoRef.current;
    if (!video) return;
    if (source === "upload") {
      video.currentTime = 0;
      video.muted = false;
      await video.play().catch(() => {
        video.muted = true;
        return video.play();
      });
    }
    let analyzer: VisionSession;
    try {
      analyzer = await VisionSession.start(corners, format, video.videoWidth / video.videoHeight || aspect);
      if (!runningRef.current) return;
      setVisionStatus("");
    } catch {
      setVisionStatus("Player detection is unavailable. You can still score manually.");
      return;
    }
    const detector = new LiveRallyDetector(analyzer.toCourt);
    detectorRef.current = detector;
    const audio = streamRef.current?.getAudioTracks() ?? [];
    if (audio.length) listenerRef.current = new LiveHitListener(new MediaStream(audio), () => detector.addHit(now()));

    let fileHits: number[] = [];
    if (source === "upload" && file) void audioHits(file).then((a) => (fileHits = a.hits));

    const tick = async () => {
      if (!runningRef.current) return;
      const t = now();
      while (fileHits.length && fileHits[0] <= t) detector.addHit(fileHits.shift()!);
      if (video.readyState >= 2 && !(source === "upload" && video.paused)) {
        const state = replayScore(setup, pointsRef.current.map((p) => p.winner));
        const lastHit = detector.hits[detector.hits.length - 1];
        const wantPose = lastHit !== undefined && t - lastHit < 5 ? t - lastHit < 0.8 : detector.frames.length % 3 === 0;
        const sample = await analyzer.analyze(video, t, state.homeNear, wantPose ? (format === "doubles" ? 4 : 2) : 0).catch(() => null);
        if (!runningRef.current) return;
        if (!sample) {
          loopRef.current = setTimeout(() => void tick(), 500);
          return;
        }
        setFrame(sample);
        const rally = detector.push(sample, state.homeNear);
        setInRally(detector.inRally);
        if (rally) onRally(rally, detector);
      }
      loopRef.current = setTimeout(() => void tick(), 150);
    };
    void tick();
  }

  async function finish() {
    setStage("analyzing");
    setProgress({ stage: "Saving the recording", fraction: 0 });
    runningRef.current = false;
    try {
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        await new Promise<void>((resolve) => {
          recorder.onstop = () => resolve();
          recorder.stop();
        });
        await writesRef.current;
      }
      if (source === "upload" && file) {
        videoRef.current?.pause();
        await putChunk(sessionRef.current, 0, file);
      }
      releaseCamera();
      await runAnalysis();
    } catch (e) {
      releaseCamera();
      setError(e instanceof Error ? e.message : "Could not finish the recording");
      setStage("failed");
    }
  }

  async function analyzeUploadDirectly() {
    if (!file) return;
    if (!validCorners(corners)) {
      setError("Drag the four corners onto the outside corners of the court.");
      return;
    }
    sessionRef.current = `draft-${Date.now()}`;
    updatePoints([]);
    setStage("analyzing");
    try {
      await putChunk(sessionRef.current, 0, file);
      await runAnalysis(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not analyze the video");
      setStage("failed");
    }
  }

  async function runAnalysis(fillGuesses = false) {
    const blob = await getVideo(sessionRef.current);
    if (!blob) throw new Error("No video was recorded");
    if (!analysisRef.current) {
      abortRef.current = new AbortController();
      analysisRef.current = await analyzeVideo(blob, setup, pointsRef.current, setProgress, abortRef.current.signal);
    }
    const analysis = analysisRef.current;
    let finalPoints = pointsRef.current;
    if (fillGuesses) {
      finalPoints = [];
      for (const r of analysis.rallies) {
        if (!r.guess) continue;
        if (replayScore(setup, finalPoints.map((p) => p.winner)).winner) break;
        finalPoints.push({ t: Math.round((r.end + 0.5) * 100) / 100, winner: r.guess, source: "auto", confidence: r.confidence });
      }
    }
    setProgress({ stage: "Saving your report", fraction: 1 });
    const { recording } = await api<{ recording: Recording }>("/api/recordings", {
      method: "POST",
      body: JSON.stringify({ playedAt: new Date().toISOString(), setup, points: finalPoints, analysis }),
    });
    await moveVideo(sessionRef.current, recording.id).catch(() => undefined);
    router.push(`/report/${recording.id}`);
  }

  async function retry() {
    setError("");
    setStage("analyzing");
    try {
      await runAnalysis(source === "upload" && pointsRef.current.length === 0);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not analyze the video");
      setStage("failed");
    }
  }

  async function discard() {
    abortRef.current?.abort();
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
    releaseCamera();
    await writesRef.current;
    if (sessionRef.current) await deleteVideo(sessionRef.current).catch(() => undefined);
    router.push("/");
  }

  const videoBox = (children: React.ReactNode) => (
    <div className="relative mx-auto w-full overflow-hidden rounded-2xl bg-black" style={{ aspectRatio: aspect, maxHeight: "70vh", maxWidth: `calc(70vh * ${aspect})` }}>
      <video
        ref={videoRef}
        className="absolute inset-0 h-full w-full"
        muted
        playsInline
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (v.videoWidth && v.videoHeight) setAspect(v.videoWidth / v.videoHeight);
        }}
      />
      {children}
    </div>
  );

  return (
    <Shell>
      {stage === "setup" ? (
        <form
          className="card mx-auto max-w-2xl space-y-5 p-5 md:p-7"
          onSubmit={(e) => {
            e.preventDefault();
            void prepare();
          }}
        >
          <h1 className="display text-3xl">{source === "camera" ? "Record a match" : "Analyze a video"}</h1>
          <Toggle
            label="Video source"
            value={source}
            options={[
              ["camera", "Camera"],
              ["upload", "Upload video"],
            ]}
            onChange={setSource}
          />
          {source === "upload" ? (
            <label className="block text-sm">
              Match video
              <input type="file" accept="video/*" required className="input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
          ) : (
            <p className="rounded-xl bg-[var(--paper-2)] p-3 text-sm">
              Place the camera behind one baseline, high enough to see all four corners of the court, and keep it still.
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Toggle
              label="Format"
              value={format}
              options={[
                ["singles", "Singles"],
                ["doubles", "Doubles"],
              ]}
              onChange={setFormat}
            />
            <Toggle
              label="Points per game"
              value={String(rules) as "21" | "15"}
              options={[
                ["21", "21"],
                ["15", "15"],
              ]}
              onChange={(v) => setRules(Number(v) as Rules)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {(["home", "away"] as Side[]).map((side) => (
              <fieldset key={side} className="space-y-2 rounded-2xl bg-[var(--paper)] p-3">
                <legend className="sr-only">{side === "home" ? "Your side" : "Opponents"}</legend>
                <p className="eyebrow">{side === "home" ? "Your side" : "Opponents"}</p>
                {playersFor(format)
                  .filter((id) => id.startsWith(side))
                  .map((id, i) => (
                    <label key={id} className="block text-sm">
                      {format === "doubles" ? `Player ${i + 1}` : "Player"}
                      <input
                        className="input"
                        maxLength={40}
                        required
                        value={names[id]}
                        onChange={(e) => setNames({ ...names, [id]: e.target.value })}
                      />
                    </label>
                  ))}
              </fieldset>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Toggle
              label="First serve"
              value={firstServer}
              options={[
                ["home", "Your side"],
                ["away", "Opponents"],
              ]}
              onChange={setFirstServer}
            />
            <Toggle
              label="Your side starts"
              value={homeStartsNear ? "near" : "far"}
              options={[
                ["near", "Near camera"],
                ["far", "Far end"],
              ]}
              onChange={(v) => setHomeStartsNear(v === "near")}
            />
          </div>
          <label className="block text-sm">
            Venue (optional)
            <input className="input" maxLength={80} value={venue} onChange={(e) => setVenue(e.target.value)} />
          </label>
          {error ? <p className="text-sm text-[var(--loss)]">{error}</p> : null}
          <button className="btn" disabled={busy}>
            {busy ? "Opening…" : source === "camera" ? "Open camera" : "Continue"}
          </button>
        </form>
      ) : null}

      {stage === "calibrate" ? (
        <div className="space-y-4">
          <div>
            <h1 className="display text-3xl">Line up the court</h1>
            <p className="text-sm text-[var(--muted)]">Drag each handle onto an outside corner of the court. The white line marks the net.</p>
          </div>
          {videoBox(<CourtOverlay corners={corners} onChange={setCorners} />)}
          {error ? <p className="text-sm text-[var(--loss)]">{error}</p> : null}
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn" onClick={() => void startLive()}>
              {source === "camera" ? "Start recording" : "Watch and score"}
            </button>
            {source === "upload" ? (
              <button type="button" className="btn btn-gold" onClick={() => void analyzeUploadDirectly()}>
                Analyze automatically
              </button>
            ) : null}
            <button type="button" className="btn btn-ghost" onClick={() => setCorners(DEFAULT_CORNERS)}>
              Reset corners
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void discard()}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {stage === "live" ? (
        <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
          <div className="space-y-3">
            {videoBox(
              <>
                <CourtOverlay corners={corners} players={frame?.players} names={setup.players} shuttle={frame?.shuttle} />
                <div className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1 text-xs font-semibold text-white">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
                  {source === "camera" ? "REC" : "PLAY"} {clock(elapsed)}
                  {inRally ? <span className="text-[var(--gold)]">· Rally</span> : null}
                </div>
              </>,
            )}
            {visionStatus ? <p className="text-sm text-[var(--muted)]">{visionStatus}</p> : null}
            <div className="grid grid-cols-2 gap-3">
              <button type="button" disabled={!!score.winner} onClick={() => award("home")} className="rounded-2xl bg-[var(--gold)] px-3 py-5 text-base font-semibold text-[var(--court-deep)] disabled:opacity-40">
                Point {teamName(setup, "home")}
              </button>
              <button type="button" disabled={!!score.winner} onClick={() => award("away")} className="rounded-2xl bg-[#4cc3ff] px-3 py-5 text-base font-semibold text-[var(--court-deep)] disabled:opacity-40">
                Point {teamName(setup, "away")}
              </button>
            </div>
            <p className="hidden text-xs text-[var(--muted)] md:block">Keyboard: ← and → award points, Backspace undoes.</p>
          </div>
          <div className="space-y-3">
            <div className="court-grid rounded-3xl bg-[var(--court-deep)] p-5 text-white">
              <Scoreboard setup={setup} state={score} />
            </div>
            <div className="card space-y-2 p-4 text-sm">
              <label className="flex items-center justify-between gap-3 font-semibold">
                Automatic scoring
                <input type="checkbox" className="h-5 w-5 accent-[var(--court)]" checked={autoScore} onChange={(e) => setAutoScore(e.target.checked)} />
              </label>
              <p className="text-[var(--muted)]">
                Automatic points are estimates from player movement, sound and the shuttle. Fix any point here or in the report.
              </p>
              {lastRally ? (
                <p>
                  Last rally {clock(lastRally.start)}–{clock(lastRally.end)}, {lastRally.hits.length} hits.{" "}
                  {lastRally.guess ? `${teamName(setup, lastRally.guess)}: ${lastRally.reason.toLowerCase()}.` : "No winner estimate, tap who won."}
                </p>
              ) : null}
            </div>
            {points.length > 0 ? (
              <div className="card max-h-56 overflow-auto p-3 text-sm">
                {[...points].reverse().map((p, ri) => {
                  const i = points.length - 1 - ri;
                  return (
                    <div key={i} className="flex items-center justify-between gap-2 border-b border-[var(--line)] py-1.5 last:border-0">
                      <span className="truncate">
                        {clock(p.t)} · {teamName(setup, p.winner)}
                        {p.source === "auto" ? <span className="ml-1 rounded bg-amber-100 px-1 text-xs">auto</span> : null}
                      </span>
                      <button
                        type="button"
                        className="shrink-0 text-xs font-semibold text-[var(--court)]"
                        onClick={() => {
                          if (pendingAutoRef.current === i) pendingAutoRef.current = null;
                          updatePoints(points.map((q, j) => (j === i ? { t: q.t, winner: q.winner === "home" ? "away" : "home", source: "manual" } : q)));
                        }}
                      >
                        Flip
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : null}
            {error ? <p className="text-sm text-[var(--loss)]">{error}</p> : null}
            <div className="flex flex-wrap gap-2">
              {source === "upload" ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    const v = videoRef.current;
                    if (!v) return;
                    if (v.paused) void v.play();
                    else v.pause();
                    setPaused(v.paused);
                  }}
                >
                  {paused ? "Resume video" : "Pause video"}
                </button>
              ) : null}
              <button type="button" className="btn btn-ghost" disabled={points.length === 0} onClick={undo}>
                Undo point
              </button>
              <button type="button" className="btn" onClick={() => void finish()}>
                {score.winner ? "Finish and analyze" : "End match and analyze"}
              </button>
              <button type="button" className="btn btn-ghost text-[var(--loss)]" onClick={() => void discard()}>
                Discard
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {stage === "analyzing" ? (
        <div className="card mx-auto max-w-xl p-7 text-center">
          <h1 className="display text-3xl">Analyzing the recording</h1>
          <p className="mt-2 text-[var(--muted)]">{progress.stage}</p>
          <div className="mt-5 h-3 overflow-hidden rounded-full bg-[var(--paper)]">
            <div className="h-full rounded-full bg-[var(--court)] transition-all" style={{ width: `${Math.round(progress.fraction * 100)}%` }} />
          </div>
          <p className="mt-2 text-sm tabular-nums">{Math.round(progress.fraction * 100)}%</p>
          <p className="mt-4 text-xs text-[var(--muted)]">The video is processed on this device and is not uploaded.</p>
        </div>
      ) : null}

      {stage === "failed" ? (
        <div className="card mx-auto max-w-xl space-y-4 p-7 text-center">
          <h1 className="display text-3xl">Analysis stopped</h1>
          <p className="text-[var(--loss)]">{error}</p>
          <div className="flex justify-center gap-3">
            <button type="button" className="btn" onClick={() => void retry()}>
              Try again
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void discard()}>
              Discard
            </button>
          </div>
        </div>
      ) : null}
    </Shell>
  );
}

function Toggle<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div>
      <p className="mb-1 text-sm">{label}</p>
      <div className="flex rounded-full bg-[var(--paper)] p-1" role="group" aria-label={label}>
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className={`flex-1 rounded-full px-3 py-2 text-sm font-semibold ${value === v ? "bg-[var(--court)] text-white" : "text-[var(--ink)]"}`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

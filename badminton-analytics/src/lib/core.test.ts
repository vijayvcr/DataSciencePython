import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeFrames, linkRallies } from "./analysis";
import { detectHits, groupHits } from "./audio";
import { COURT_CORNERS, DEFAULT_CORNERS, homography, project, validCorners } from "./court";
import type { MatchSetup, PointEvent } from "./model";
import { gameWinner, replayScore, type Side } from "./scoring";
import { PlayerTracker, type FrameSample } from "./tracking";

const setup = (format: MatchSetup["format"]): MatchSetup => ({
  format,
  rules: 21,
  players: { home0: "A", home1: "B", away0: "C", away1: "D" },
  firstServer: "home",
  homeStartsNear: true,
  corners: DEFAULT_CORNERS,
  venue: "",
});

test("game scoring follows 21 and 15 point rules", () => {
  assert.equal(gameWinner(21, 19), "home");
  assert.equal(gameWinner(21, 20), null);
  assert.equal(gameWinner(20, 22), "away");
  assert.equal(gameWinner(30, 29), "home");
  assert.equal(gameWinner(15, 10, 15), "home");
  assert.equal(gameWinner(21, 20, 15), "home");
});

test("doubles serve rotation and end changes", () => {
  const cfg = setup("doubles");
  let s = replayScore(cfg, ["home"]);
  assert.equal(s.server, "home0");
  assert.equal(s.serveCourt, "left");
  s = replayScore(cfg, ["home", "away"]);
  assert.equal(s.server, "away1");
  assert.equal(s.serveCourt, "left");
  assert.equal(s.receiver, "home0");
  s = replayScore(cfg, Array<Side>(21).fill("home"));
  assert.equal(s.game, 2);
  assert.equal(s.homeNear, false);
  s = replayScore(cfg, [...Array<Side>(21).fill("home"), ...Array<Side>(21).fill("away"), ...Array<Side>(11).fill("home")]);
  assert.equal(s.game, 3);
  assert.equal(s.homeNear, false);
  s = replayScore(cfg, Array<Side>(50).fill("away"));
  assert.equal(s.winner, "away");
  assert.equal(s.points.length, 42);
});

test("homography maps court corners", () => {
  assert.ok(validCorners(DEFAULT_CORNERS));
  const h = homography(DEFAULT_CORNERS, COURT_CORNERS)!;
  const p = project(h, DEFAULT_CORNERS[2]);
  assert.ok(Math.abs(p.x - 6.1) < 1e-6 && Math.abs(p.y - 13.4) < 1e-6);
  assert.ok(!validCorners([DEFAULT_CORNERS[0], DEFAULT_CORNERS[2], DEFAULT_CORNERS[1], DEFAULT_CORNERS[3]]));
});

test("audio hits are found and grouped", () => {
  const rate = 16000;
  const pcm = new Float32Array(rate * 12);
  for (let i = 0; i < pcm.length; i += 1) pcm[i] = (Math.random() - 0.5) * 0.002;
  for (const t of [1, 2, 3, 9, 10]) {
    for (let i = 0; i < 160; i += 1) pcm[t * rate + i] = i % 2 ? 0.8 : -0.8;
  }
  const hits = detectHits(pcm, rate);
  assert.equal(hits.length, 5);
  assert.equal(groupHits(hits).length, 2);
});

test("tracker keeps doubles partners apart", () => {
  const tracker = new PlayerTracker("doubles");
  const box = { x: 0, y: 0, w: 0.1, h: 0.2 };
  const det = (x: number, y: number, c: number) => ({ box: { ...box, x: x / 10, y: y / 20 }, score: 0.9, court: { x, y }, color: c ? [1, 0] : [0, 1] });
  const first = tracker.update(0, [det(4.5, 3, 0), det(1.5, 3, 1), det(1.5, 10, 0), det(4.5, 10, 1)], true);
  assert.equal(first.length, 4);
  assert.equal(first.find((p) => p.player === "home0")!.court.x, 4.5);
  const second = tracker.update(0.3, [det(1.7, 3, 1), det(4.3, 3.2, 0)], true);
  assert.equal(second.find((p) => p.player === "home0")!.court.x, 4.3);
  assert.equal(second.find((p) => p.player === "home1")!.court.x, 1.7);
});

test("analysis produces stats for singles and doubles", () => {
  for (const format of ["singles", "doubles"] as const) {
    const ids = format === "doubles" ? (["home0", "home1", "away0", "away1"] as const) : (["home0", "away0"] as const);
    const frames: FrameSample[] = [];
    for (let i = 0; i < 120; i += 1) {
      const t = i / 4;
      frames.push({
        t,
        motion: 0.01,
        players: ids.map((player, k) => ({
          player,
          box: { x: 0.1 * k, y: 0.2, w: 0.05, h: 0.2 },
          court: { x: 2 + k + Math.sin(t) * 0.5, y: (player.startsWith("home") ? 3 : 10) + Math.cos(t) * 0.5 },
        })),
      });
    }
    const points: PointEvent[] = [
      { t: 8, winner: "home", source: "manual" },
      { t: 20, winner: "away", source: "manual" },
    ];
    const a = analyzeFrames({ setup: setup(format), frames, audioHits: [2, 3, 4, 5, 6, 14, 15, 16, 17], hasAudio: true, points, duration: 30 });
    assert.equal(a.players.length, ids.length);
    assert.equal(a.pairs.length, format === "doubles" ? 2 : 0);
    assert.ok(a.players.every((p) => p.distance > 0));
    assert.equal(linkRallies(a.rallies, points).filter((l) => l.point).length, 2);
  }
});

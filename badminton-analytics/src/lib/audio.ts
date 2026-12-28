/** Finds sharp impact sounds, such as racket hits, in mono PCM audio. Returns times in seconds. */
export function detectHits(samples: Float32Array, sampleRate: number): number[] {
  const hop = Math.max(1, Math.round(sampleRate * 0.01));
  const frames = Math.floor(samples.length / hop);
  if (frames < 10) return [];

  // High-pass by first difference so low crowd rumble counts for less.
  const energy = new Float32Array(frames);
  for (let f = 0; f < frames; f += 1) {
    let sum = 0;
    const start = f * hop;
    for (let i = start + 1; i < start + hop; i += 1) {
      const d = samples[i] - samples[i - 1];
      sum += d * d;
    }
    energy[f] = Math.sqrt(sum / hop);
  }

  const hits: number[] = [];
  let floor = 0;
  let last = -Infinity;
  for (let f = 1; f < frames - 1; f += 1) {
    const e = energy[f];
    if (f === 1) floor = e;
    const threshold = Math.max(floor * 4, 0.004);
    const isPeak = e >= energy[f - 1] && e >= energy[f + 1];
    const rise = e - energy[Math.max(0, f - 3)];
    if (isPeak && e > threshold && rise > floor * 2.5 && (f - last) * 0.01 > 0.35) {
      hits.push((f * hop) / sampleRate);
      last = f;
    }
    floor = floor * 0.98 + Math.min(e, floor * 3 + 0.002) * 0.02;
  }
  return hits;
}

/** Groups hit times into rallies wherever hits are close together. */
export function groupHits(hits: number[], maxGap = 3.2, minHits = 2): { start: number; end: number; hits: number[] }[] {
  const groups: number[][] = [];
  for (const hit of hits) {
    const current = groups[groups.length - 1];
    if (current && hit - current[current.length - 1] <= maxGap) current.push(hit);
    else groups.push([hit]);
  }
  return groups
    .filter((g) => g.length >= minHits)
    .map((g) => ({ start: Math.max(0, g[0] - 0.4), end: g[g.length - 1] + 1.2, hits: g }));
}

# Shuttlewise

Record a badminton match, keep score live, and get a report built from the video. Singles and doubles are both supported.

## Run locally

```bash
cd badminton-analytics
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Camera recording needs `localhost` or HTTPS. Local development uses an embedded Postgres database and a simulated signed-in viewer.

## How it works

1. Choose singles or doubles, 21- or 15-point games, the players, and who serves first.
2. Open the camera or upload a video, then drag the four court corners into place.
3. While recording, Shuttlewise tracks the players and keeps score, including serve rotation and changes of end. Automatic scoring estimates each point, and you can award, flip or undo points at any time.
4. When the match ends, the recording is analyzed on the device for player movement, rally timing and shots.

The report shows court heatmaps, distance and speed, shot mix, rally lengths, serve and receive win rates, and for doubles the pair's formations, spacing and shot share. Each rally can be replayed and its winner corrected.

## Storage

Videos stay in the browser's IndexedDB on the device that recorded them. Scores and analysis results are saved per viewer in Postgres.

## Limits

Automatic scoring and shot types are estimates from player pose, movement, sound and a simple shuttle detector. A steady camera placed high behind one baseline gives the best results.

Player detection and pose use MediaPipe models (`public/models`, Apache 2.0).

## Checks

```bash
npm test
npm run lint
npm run build
```

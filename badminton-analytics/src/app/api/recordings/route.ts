import { InputError, fail, handleError, json, ownerKey, readJson, requireViewer } from "@/lib/auth";
import { countRecordings, createRecording, listRecordings } from "@/lib/recordings";
import { parseAnalysis, parsePoints, parseSetup } from "@/lib/validation";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  try {
    return json({ recordings: await listRecordings(ownerKey(identity)) });
  } catch (error) {
    return handleError(error, "Could not load recordings");
  }
}

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  try {
    const owner = ownerKey(identity);
    const body = await readJson(request);
    const playedAt = new Date(typeof body.playedAt === "string" ? body.playedAt : Date.now());
    if (Number.isNaN(playedAt.getTime())) throw new InputError("Match date is invalid");
    const input = {
      playedAt: playedAt.toISOString(),
      setup: parseSetup(body.setup),
      points: parsePoints(body.points),
      analysis: parseAnalysis(body.analysis),
    };
    if ((await countRecordings(owner)) >= 500) return fail("Recording limit reached. Delete an older match first.", 409);
    return json({ recording: await createRecording(owner, input) }, 201);
  } catch (error) {
    return handleError(error, "Could not save the recording");
  }
}

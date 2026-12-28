import { fail, handleError, json, ownerKey, readJson, requireViewer } from "@/lib/auth";
import { deleteRecording, getRecording, updatePoints } from "@/lib/recordings";
import { parsePoints } from "@/lib/validation";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  try {
    const recording = await getRecording(ownerKey(identity), (await context.params).id);
    return recording ? json({ recording }) : fail("Recording not found", 404);
  } catch (error) {
    return handleError(error, "Could not load the recording");
  }
}

export async function PATCH(request: Request, context: Context) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  try {
    const points = parsePoints((await readJson(request, 100_000)).points);
    const recording = await updatePoints(ownerKey(identity), (await context.params).id, points);
    return recording ? json({ recording }) : fail("Recording not found", 404);
  } catch (error) {
    return handleError(error, "Could not update the score");
  }
}

export async function DELETE(request: Request, context: Context) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  try {
    const deleted = await deleteRecording(ownerKey(identity), (await context.params).id);
    return deleted ? json({ ok: true }) : fail("Recording not found", 404);
  } catch (error) {
    return handleError(error, "Could not delete the recording");
  }
}

const DB = "shuttlewise-video";
const STORE = "chunks";

type Chunk = { key: string; session: string; index: number; blob: Blob };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: "key" });
      store.createIndex("session", "session");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = run(t.objectStore(STORE));
    t.oncomplete = () => {
      db.close();
      resolve(req.result);
    };
    t.onerror = () => {
      db.close();
      reject(t.error);
    };
    t.onabort = () => {
      db.close();
      reject(t.error);
    };
  });
}

export async function putChunk(session: string, index: number, blob: Blob): Promise<void> {
  await tx("readwrite", (s) => s.put({ key: `${session}:${index}`, session, index, blob } satisfies Chunk));
}

export async function getVideo(session: string): Promise<Blob | null> {
  const chunks = await tx<Chunk[]>("readonly", (s) => s.index("session").getAll(session));
  if (chunks.length === 0) return null;
  chunks.sort((a, b) => a.index - b.index);
  if (chunks.length === 1) return chunks[0].blob;
  return new Blob(
    chunks.map((c) => c.blob),
    { type: chunks[0].blob.type },
  );
}

export async function deleteVideo(session: string): Promise<void> {
  const keys = await tx<IDBValidKey[]>("readonly", (s) => s.index("session").getAllKeys(session));
  if (keys.length === 0) return;
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction(STORE, "readwrite");
    for (const key of keys) t.objectStore(STORE).delete(key);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
  db.close();
}

export async function moveVideo(from: string, to: string): Promise<void> {
  const blob = await getVideo(from);
  if (!blob) return;
  await putChunk(to, 0, blob);
  await deleteVideo(from);
}

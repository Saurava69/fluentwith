// Audio-clip storage abstraction.
//
// One interface, multiple implementations. Today we ship the local-only
// IndexedDB version. When you're ready for cross-device persistence, drop in
// `VercelBlobAudioStorage` (or S3, R2, anything) - the call sites don't
// change.
//
// Key shape: `reading:${sessionId}` - but the abstraction doesn't care; it
// treats keys as opaque strings. Callers build the keys.

export interface StoredAudio {
  /** The audio bytes. */
  blob: Blob;
  /** MIME type from the recorder, e.g. "audio/webm;codecs=opus". */
  mimeType: string;
  /** When it was stored (epoch ms). */
  createdAt: number;
  /** Duration in ms, if the recorder was able to measure it. */
  durationMs?: number;
}

export interface AudioStorage {
  save(key: string, audio: StoredAudio): Promise<void>;
  load(key: string): Promise<StoredAudio | null>;
  delete(key: string): Promise<void>;
  /** Returns true when this storage is reachable in the current environment.
   *  IndexedDB returns false outside the browser; cloud impls would check
   *  whether their token/env is configured. */
  available(): boolean;
}

// ─── IndexedDB implementation ─────────────────────────────────────────────

const DB_NAME = "fluentwith-audio";
const DB_VERSION = 1;
const STORE = "clips";

interface AudioRecord {
  key: string;
  blob: Blob;
  mimeType: string;
  createdAt: number;
  durationMs?: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.reject(new Error("IndexedDB not available"));
  }
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

class IndexedDbAudioStorage implements AudioStorage {
  available(): boolean {
    return typeof window !== "undefined" && "indexedDB" in window;
  }

  async save(key: string, audio: StoredAudio): Promise<void> {
    const db = await openDb();
    const record: AudioRecord = {
      key,
      blob: audio.blob,
      mimeType: audio.mimeType,
      createdAt: audio.createdAt,
      durationMs: audio.durationMs,
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async load(key: string): Promise<StoredAudio | null> {
    const db = await openDb();
    const record = await new Promise<AudioRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve((req.result as AudioRecord | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    if (!record) return null;
    return {
      blob: record.blob,
      mimeType: record.mimeType,
      createdAt: record.createdAt,
      durationMs: record.durationMs,
    };
  }

  async delete(key: string): Promise<void> {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

// ─── Provider selection ────────────────────────────────────────────────────
// One process-lifetime singleton. Today: IndexedDB. Tomorrow: swap by
// reading an env flag and returning a VercelBlobAudioStorage instance here.
// Call-sites use audioStorage() and don't care which impl is active.

let cached: AudioStorage | null = null;

export function audioStorage(): AudioStorage {
  if (cached) return cached;
  // When you wire Vercel Blob:
  //   if (process.env.NEXT_PUBLIC_AUDIO_STORAGE === "blob") {
  //     cached = new VercelBlobAudioStorage();
  //     return cached;
  //   }
  cached = new IndexedDbAudioStorage();
  return cached;
}

/** Build the canonical key for a reading session's audio. SessionIds are
 *  UUIDs and not enumerable, but on a shared device a previous user's clips
 *  technically remain in this origin's IndexedDB until their sessions are
 *  purged. Sign-out clears the database via `clearAll()` below. */
export function readingAudioKey(sessionId: string): string {
  return `reading:${sessionId}`;
}

/** Wipe every stored audio clip - call this on sign-out so a shared device
 *  doesn't carry blobs across accounts. Best-effort: failures are swallowed
 *  because the user is leaving and we don't want to block sign-out. */
export async function clearAllAudio(): Promise<void> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* best-effort */
  }
}

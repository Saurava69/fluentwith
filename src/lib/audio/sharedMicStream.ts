// Shared microphone stream.
//
// Reason this exists: opening multiple parallel `getUserMedia` calls in the
// browser creates separate AEC pipelines that fight each other. The audible
// symptom is echo / double-tracking when you're recording while another
// stream is also live (e.g. an audio meter for VAD).
//
// We can't share with Web Speech API — it opens its own internal stream
// and doesn't accept ours. But everyone ELSE (the meter, the recorder,
// future analysers) can subscribe to a single shared stream owned here.
//
// Reference-counted: callers `acquire()` and later `release()`. The stream
// is opened on the first acquire and torn down once the last release runs.

let streamPromise: Promise<MediaStream> | null = null;
let stream: MediaStream | null = null;
let refCount = 0;

const CONSTRAINTS: MediaStreamConstraints = {
  audio: {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  },
};

/**
 * Get a reference to the shared mic stream. The same MediaStream is returned
 * to every concurrent caller. When you're done, call the returned `release`
 * function. The stream is closed when refCount hits zero.
 */
export async function acquireSharedMicStream(): Promise<{
  stream: MediaStream;
  release: () => void;
}> {
  refCount++;

  if (!streamPromise) {
    streamPromise = navigator.mediaDevices.getUserMedia(CONSTRAINTS).then((s) => {
      stream = s;
      return s;
    });
  }

  let acquiredStream: MediaStream;
  try {
    acquiredStream = await streamPromise;
  } catch (e) {
    // Permission denied / no mic — undo our refcount increment.
    refCount = Math.max(0, refCount - 1);
    streamPromise = null;
    stream = null;
    throw e;
  }

  let released = false;
  function release() {
    if (released) return;
    released = true;
    refCount = Math.max(0, refCount - 1);
    if (refCount === 0) {
      // Last consumer left — actually close the mic.
      if (stream) {
        for (const t of stream.getTracks()) t.stop();
      }
      stream = null;
      streamPromise = null;
    }
  }

  return { stream: acquiredStream, release };
}

/** True if the shared stream is currently open. Useful for diagnostics. */
export function sharedMicIsOpen(): boolean {
  return stream !== null;
}

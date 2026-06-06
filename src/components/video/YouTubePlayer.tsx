"use client";

// YouTubePlayer - thin wrapper around `react-youtube` enforcing
// mobile-friendly defaults and exposing an imperative ref so the parent
// can seek to a cue start time when the user taps a saved-item.
//
// Lazy-mount: until the user clicks our custom play overlay, we render
// only a poster image (YouTube's thumbnail) with our own play button.
// The iframe doesn't load at all. Two reasons:
//   1. Cleaner look - YouTube's pre-play frame includes a title bar,
//      avatar, "More videos" button, and link icon that we can't
//      remove via player params. Our overlay sidesteps all of that.
//   2. Faster TTI - every iframe is its own browsing context with its
//      own bundle. We only pay that cost when the user actually starts.
//
// On first play click we mount the iframe with `autoplay: 1`, which
// also bypasses the YouTube-branded paused-frame entirely. Subsequent
// pause/resume keeps the iframe loaded; the user only sees our
// overlay once per session.
//
// Mobile-friendly defaults (post-mount):
//   - playsinline: 1 → on iPhone, video plays inline instead of forcing
//     fullscreen. Without this, every tap on the video on an iPhone
//     pulls the user out of our caption UI.
//   - modestbranding: 1 → reduces YouTube branding overlay (no
//     suggestions card on pause).
//   - rel: 0 → end-of-video shows only "more from this channel", not a
//     wall of unrelated suggested videos.
//
// Progress polling: react-youtube emits onStateChange but not a
// continuous time signal. We tick at 4 Hz (250 ms) which is fast enough
// for the active-cue highlighter to feel snappy and slow enough to be
// trivial CPU.

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Play } from "lucide-react";
import YouTube, { type YouTubeEvent, type YouTubePlayer as YT } from "react-youtube";

export interface YouTubePlayerHandle {
  play(): void;
  pause(): void;
  /** Seek to `seconds`. By default also resumes playback (the common
   *  case is "tap a saved item to jump there and play"). Pass
   *  `{ keepPaused: true }` to preserve the current paused state -
   *  used by the caption-sync nudge so a paused video stays paused. */
  seekTo(seconds: number, opts?: { keepPaused?: boolean }): void;
  getCurrentTime(): number;
}

interface YouTubePlayerProps {
  youtubeId: string;
  /** Optional start time in seconds. When provided, the iframe loads
   *  with playerVars.start = startAtSec, so the video begins playback
   *  at that timestamp without us having to issue a separate seekTo
   *  call. This is the right path for deep-links from the saved page;
   *  using seekTo() right after onReady is unreliable because the
   *  YouTube API can ignore seeks issued before the video is queued. */
  startAtSec?: number | null;
  /** Auto-mount the iframe on first render instead of waiting for the
   *  user to click our custom poster. Used for deep-links from saved
   *  items where the user's intent is "open this at that timestamp" -
   *  making them click play again is a redundant gesture. */
  autoMount?: boolean;
  /** Fired ~4 times/sec with the current playback time in seconds while
   *  the player is playing. */
  onTime?: (seconds: number) => void;
  /** Fired once on player ready. */
  onReady?: () => void;
  /** Fired when the video reaches its end. */
  onEnded?: () => void;
}

export const YouTubePlayer = forwardRef<YouTubePlayerHandle, YouTubePlayerProps>(
  function YouTubePlayer({ youtubeId, startAtSec, autoMount, onTime, onReady, onEnded }, ref) {
    const playerRef = useRef<YT | null>(null);
    const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
    // Auto-mount when the parent passes autoMount (deep-link from saved
    // page). Otherwise show our poster + play overlay until first click.
    const [mounted, setMounted] = useState(autoMount ?? false);
    // Pending seek: if seekTo() is called before the iframe is mounted
    // (e.g., user taps a saved item before clicking play), stash the
    // target and apply it on ready. Without this the seek silently
    // no-ops because playerRef.current is null.
    const pendingSeekSec = useRef<number | null>(null);

    useImperativeHandle(ref, () => ({
      play: () => {
        if (!mounted) {
          setMounted(true);
          return;
        }
        playerRef.current?.playVideo?.();
      },
      pause: () => playerRef.current?.pauseVideo?.(),
      seekTo: (seconds: number, opts?: { keepPaused?: boolean }) => {
        if (!mounted) {
          // Mount and remember where to land. autoplay handles play
          // unless keepPaused was requested (rare in this branch).
          pendingSeekSec.current = seconds;
          setMounted(true);
          return;
        }
        playerRef.current?.seekTo?.(seconds, true);
        if (!opts?.keepPaused) {
          playerRef.current?.playVideo?.();
        }
      },
      getCurrentTime: () => playerRef.current?.getCurrentTime?.() ?? 0,
    }));

    useEffect(() => {
      return () => {
        if (tickRef.current) {
          clearInterval(tickRef.current);
          tickRef.current = null;
        }
      };
    }, []);

    function handleReady(e: YouTubeEvent) {
      playerRef.current = e.target;
      if (pendingSeekSec.current !== null) {
        e.target.seekTo(pendingSeekSec.current, true);
        pendingSeekSec.current = null;
      }
      onReady?.();
    }

    function handleStateChange(e: YouTubeEvent) {
      // YT.PlayerState.PLAYING = 1
      const PLAYING = 1;
      const ENDED = 0;
      if (e.data === PLAYING) {
        if (!tickRef.current && onTime) {
          tickRef.current = setInterval(() => {
            const t = playerRef.current?.getCurrentTime?.() ?? 0;
            onTime(t);
          }, 250);
        }
      } else {
        if (tickRef.current) {
          clearInterval(tickRef.current);
          tickRef.current = null;
        }
      }
      if (e.data === ENDED) {
        onEnded?.();
      }
    }

    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black shadow-lg ring-1 ring-black/5">
        {!mounted ? (
          // Custom poster + play overlay. No iframe yet.
          <button
            type="button"
            onClick={() => setMounted(true)}
            aria-label="Play video"
            className="group absolute inset-0 flex h-full w-full items-center justify-center"
          >
            {/* maxresdefault is the sharpest poster but 404s on some
                videos; fall back to hqdefault on error (always exists). */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`https://i.ytimg.com/vi/${youtubeId}/maxresdefault.jpg`}
              onError={(e) => {
                e.currentTarget.src = `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;
              }}
              alt=""
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
            {/* Subtle gradient so the play button always has contrast
                regardless of thumbnail brightness. */}
            <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/30" aria-hidden="true" />
            <span
              className="relative flex h-16 w-16 items-center justify-center rounded-full bg-[var(--color-paper-2)]/95 text-[var(--color-ink)] shadow-2xl transition-all duration-200 group-hover:scale-110 group-hover:bg-[var(--color-line)] sm:h-20 sm:w-20"
              aria-hidden="true"
            >
              <Play className="h-7 w-7 translate-x-0.5 fill-current sm:h-8 sm:w-8" strokeWidth={0} />
            </span>
          </button>
        ) : (
          <YouTube
            videoId={youtubeId}
            onReady={handleReady}
            onStateChange={handleStateChange}
            opts={{
              // Force the privacy-enhanced host. Smaller cookie footprint
              // than youtube.com, recommended for third-party embeds, and
              // it's whitelisted in our CSP frame-src.
              host: "https://www.youtube-nocookie.com",
              playerVars: {
                // autoplay 1 - user clicked our overlay to mount this,
                // so the implicit user-gesture lets autoplay through.
                // Also avoids ever showing YouTube's branded paused
                // frame (title bar, avatar, More videos button).
                autoplay: 1,
                playsinline: 1,
                modestbranding: 1,
                rel: 0,
                // We render captions in our own DOM, so disable the
                // YouTube overlay captions to avoid double-display.
                cc_load_policy: 0,
                // origin must match this page's origin for the
                // postMessage bridge between iframe and host page.
                origin: typeof window !== "undefined" ? window.location.origin : undefined,
                // Deep-link start time. The IFrame API reads this on
                // initial load and queues the video at that timestamp
                // - much more reliable than calling seekTo() right
                // after onReady, which can race with the player's own
                // initialization and silently no-op.
                ...(startAtSec && startAtSec > 0 ? { start: Math.floor(startAtSec) } : {}),
              },
            }}
            // YouTube iframe inherits its parent's size when width/height
            // are 100%. We control aspect via the wrapper div above.
            iframeClassName="absolute inset-0 h-full w-full"
            className="absolute inset-0 h-full w-full"
          />
        )}
      </div>
    );
  },
);

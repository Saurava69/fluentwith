// Parse a YouTube URL or bare 11-char id. Pure function - no fetch, no
// node dependencies - so it's safe to import from client components and
// server routes alike. Kept separate from lib/video/youtube.ts (which
// pulls in the caption-fetcher) so the client bundle stays small.
//
// Accepts:
//   - https://youtu.be/<id>
//   - https://(www|m).youtube.com/watch?v=<id>
//   - https://(www|m).youtube.com/shorts/<id>
//   - https://(www|m).youtube.com/embed/<id>
//   - https://(www|m).youtube.com/v/<id>
//   - https://(www|m).youtube.com/live/<id>
//   - youtu.be/<id>           (no scheme)
//   - <id>                    (bare 11-char id)
// Rejects everything else, including playlists without a `v=` param,
// channel URLs, etc.

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function parseYoutubeUrl(input: string): { youtubeId: string } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_RE.test(trimmed)) return { youtubeId: trimmed };

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./, "");
  let id: string | null = null;

  if (host === "youtu.be") {
    id = url.pathname.slice(1).split("/")[0] ?? null;
  } else if (host === "youtube.com" || host === "m.youtube.com") {
    if (url.pathname === "/watch") {
      id = url.searchParams.get("v");
    } else {
      const m = url.pathname.match(/^\/(?:shorts|embed|v|live)\/([^/?]+)/);
      if (m) id = m[1] ?? null;
    }
  }

  if (!id || !YOUTUBE_ID_RE.test(id)) return null;
  return { youtubeId: id };
}

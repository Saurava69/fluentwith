// ThemeScript — runs synchronously in <head> before any rendering, so
// the page paints with the correct theme on first frame. Without this,
// the browser would render the default (light) theme, then React
// hydrates and switches to dark, producing a brief flash.
//
// Strategy: a tiny inline IIFE that:
//   1. Reads localStorage["fluentwith:theme"] (the user's saved choice).
//   2. If "light" or "dark", uses it directly.
//   3. If "system" or missing, reads `prefers-color-scheme`.
//   4. Sets `data-theme` on <html> with the resolved value.
//
// We use `dangerouslySetInnerHTML` because the script must run
// inline (not as an external module) to beat first paint. The
// content is a fixed string, no user input, no XSS surface.

const THEME_INIT_SCRIPT = `
(function(){
  try {
    var c = localStorage.getItem("fluentwith:theme");
    var r = "light";
    if (c === "dark") {
      r = "dark";
    } else if (c === "light") {
      r = "light";
    } else {
      // "system" or missing — fall through to OS preference.
      r = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    }
    document.documentElement.dataset.theme = r;
  } catch (e) {
    // localStorage disabled / private mode — leave default light theme.
  }
})();
`;

export function ThemeScript() {
  return (
    <script
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
    />
  );
}

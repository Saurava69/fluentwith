// Shadow-DOM root for the floating UI.
//
// We mount on documentElement (NOT body) for two reasons:
//   1. Sites like Gmail re-render <body> aggressively; documentElement is
//      stable across SPA route changes.
//   2. Pages with body { overflow: hidden } can clip a body-mounted
//      overlay; documentElement is one level higher and won't.
//
// All popover styling lives inside the shadow root (theme.css imported as
// `?inline` so Vite gives us a string we can stuff into a <style> tag).
// Page styles can't bleed in through the closed boundary.

// Vite-specific: `?inline` returns the bundled stylesheet as a string.
// eslint-disable-next-line import/no-unresolved
import themeCss from "./theme.css?inline";

const HOST_ID = "fluentwith-overlay-host";

export interface ShadowMount {
  host: HTMLDivElement;
  shadow: ShadowRoot;
  /** A node we use as the React render target; lives inside the shadow. */
  reactRoot: HTMLDivElement;
  isOwnNode(node: Node | null): boolean;
}

export function mountShadow(): ShadowMount {
  // Idempotent - hot reloads can re-import this module and we don't want
  // duplicate hosts. The previous host is removed if present.
  const existing = document.getElementById(HOST_ID);
  if (existing) existing.remove();

  const host = document.createElement("div");
  host.id = HOST_ID;
  // Host is page-anchored at (0,0). Children render at their pageRect
  // coordinates with position: absolute, so they scroll naturally with
  // the document - the chip stays glued to the selected word, not to a
  // fixed viewport coordinate. pointer-events: none lets clicks fall
  // through; children re-enable as needed.
  host.style.cssText =
    "all: initial; position: absolute; top: 0; left: 0; width: 0; height: 0; pointer-events: none; z-index: 2147483647;";
  document.documentElement.appendChild(host);

  const shadow = host.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent = themeCss;
  shadow.appendChild(style);

  const reactRoot = document.createElement("div");
  reactRoot.id = "fluentwith-react-root";
  // Wrapper itself is a 0x0 anchor at (0,0); children position absolutely
  // using page coordinates. pointer-events: none on the wrapper, re-enabled
  // on individual children.
  reactRoot.style.cssText = "position: absolute; top: 0; left: 0; width: 0; height: 0; pointer-events: none;";
  shadow.appendChild(reactRoot);

  return {
    host,
    shadow,
    reactRoot,
    isOwnNode(node) {
      if (!node) return false;
      // Cheap path: walk up the DOM looking for the host. ShadowRoot's
      // host backreference handles the case where the node is INSIDE the
      // shadow tree (its rootNode === shadow, whose host === our host).
      let cur: Node | null = node;
      while (cur) {
        if (cur === host) return true;
        const root = (cur as Node).getRootNode?.();
        if (root && root instanceof ShadowRoot && root.host === host) return true;
        cur = (cur as Node).parentNode;
      }
      return false;
    },
  };
}

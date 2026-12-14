// Robust wordpos loader shared by src/lib/vocab/wordnet.ts and
// src/lib/srs/distractors.ts.
//
// wordpos is a CJS module with `module.exports = WordPOS` and static
// props bolted on (`WordPOS.defaults`, `WordPOS.WNdb`, `WordPOS.stopwords`).
// When loaded through the various bundler/runtime paths, the imported
// `mod` can be:
//
//   Node native import():     { default: Fn, 'module.exports': Fn, ...statics }
//   Webpack (Next.js SSR):    An __esModule wrapper; the real function
//                              sometimes surfaces on `.default`, sometimes
//                              on the `"module.exports"` string key,
//                              and sometimes `.default` is undefined
//                              (webpack's CJS interop quirk when the
//                              module bolts statics onto the function
//                              before the final `module.exports =`).
//   CommonJS require():       The function directly (typeof === "function").
//
// The two-branch `typeof mod === "function" ? mod : mod.default` we had
// before missed the case where the wrapper is a namespace object with
// an undefined `.default`. This resolver tries every candidate shape
// and picks the first one that LOOKS like the wordpos constructor —
// checking for the static `.defaults` prop as a positive signal.

import type { WordPosInstance } from "./wordposTypes";
import { buildFastIndexOnce } from "./wordposFastIndex";

type Ctor = new () => WordPosInstance;

let wpPromise: Promise<WordPosInstance> | null = null;

/** Return the process-wide wordpos instance, building the fast-index
 *  files lazily on first use if the postinstall hook didn't run. */
export function getWordPos(): Promise<WordPosInstance> {
  if (!wpPromise) {
    wpPromise = (async () => {
      const WordPOS = await resolveWordPosCtor();
      try {
        return new WordPOS();
      } catch (err) {
        // wordpos's constructor eagerly loads fast-index.*.json from
        // node_modules/wordnet-db/dict/. In environments where the
        // postinstall hook was blocked by npm config, these files
        // don't exist and the ctor throws ENOENT. Build them now,
        // then retry once.
        if (err instanceof Error && /fast-index/.test(err.message)) {
          await buildFastIndexOnce();
          return new WordPOS();
        }
        throw err;
      }
    })().catch((err) => {
      wpPromise = null;
      throw err;
    });
  }
  return wpPromise;
}

async function resolveWordPosCtor(): Promise<Ctor> {
  // Use createRequire instead of dynamic `import()`.
  //
  // Why: wordpos's constructor does `this.options = _.defaults(...,
  // WordPOS.defaults)` using a FREE VARIABLE reference to WordPOS
  // inside its own function body. When webpack processes the CJS
  // module and rewrites `module.exports = WordPOS`, it breaks the
  // inner closure binding — the `WordPOS` identifier inside the fn
  // body resolves to undefined because webpack's module wrapper
  // hoists the `module.exports` assignment above the `var WordPOS =
  // function(...)` declaration.
  //
  // Native Node `require()` doesn't touch the module source — the
  // original `var WordPOS = function() { ... WordPOS.defaults ... }`
  // stays intact and the closure binding resolves correctly. We route
  // through createRequire because Next.js's server runtime is ESM; a
  // top-level `require()` isn't syntactically available.
  //
  // Finding createRequire is itself annoying: Webpack intercepts
  // `import("node:module")` and the usual `.createRequire` field is
  // missing on the returned namespace. Three fallbacks:
  //   1. the direct named export (works in native Node)
  //   2. the module's `.default.createRequire` (works under some
  //      __esModule wrappers)
  //   3. `eval('require')` as a last resort — webpack can't
  //      statically detect the require call so it leaves it alone;
  //      Node provides the real require in this scope at runtime.
  //
  // This is specifically a wordpos issue (its constructor self-
  // references in a way webpack's CJS interop mangles). The rest of
  // the codebase keeps using `import()` fine.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const nodeModule: any = await import("node:module");
  type CreateRequireFn = (filename: string | URL) => NodeRequire;
  const createRequireFn: CreateRequireFn | undefined =
    nodeModule?.createRequire
    ?? nodeModule?.default?.createRequire;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let WordPOS: any;
  if (typeof createRequireFn === "function") {
    const req = createRequireFn(import.meta.url);
    WordPOS = req("wordpos");
  } else {
    // Webpack stripped node:module. Reach for the real require via
    // Function constructor — bypasses static analysis. `eval` would
    // also work but earns a stricter CSP shrug; Function is cleaner.
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const realRequire = new Function("mod", "return require(mod);") as (mod: string) => unknown;
    WordPOS = realRequire("wordpos");
  }

  if (typeof WordPOS !== "function" || !WordPOS.defaults) {
    throw new Error(
      `wordpos: unexpected require() shape. typeof=${typeof WordPOS}, ` +
      `keys=${Object.keys(WordPOS || {}).join(",")}`,
    );
  }
  return WordPOS as Ctor;
}

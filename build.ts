/**
 * Build every bridge to a self-contained CJS bundle Comical can load. Output uses the transient
 * `.build/<id>/dist/bridge.js` layout (gitignored) so `comical registry publish --bridges-dir
 * ./.build` discovers them; the published index.json + served bundles land at the repo root.
 *
 * `src/core/` is shared code, not a bridge: each bundle inlines what it imports from there.
 * @comical/* is resolved via tsconfig paths (local link to ../comical for now).
 *
 * Each bundle opens with the notices of the packages it holds, and THIRD_PARTY_NOTICES.md lists
 * them for the repo (notices.ts). Which packages those are is only known from a built bundle, so
 * each bridge is built twice: once to read them, once with the comment in place.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Notice, banner, markdown, noticesOf, ownLicense } from "./notices.ts";

const ROOT = import.meta.dir;

// Some on-device engines (JSC on iOS, QuickJS on Android) define no global `console`, so a stray
// `console.log` would throw a ReferenceError there. Install a no-op one only when it is missing.
const CONSOLE_SHIM =
  "if(typeof console==='undefined'){var __noop=function(){};" +
  "globalThis.console={log:__noop,info:__noop,warn:__noop,error:__noop,debug:__noop,trace:__noop};}";

const bridges: Array<{ id: string; src: string }> = [
  { id: "opds", src: "opds.ts" },
  { id: "komga", src: "komga.ts" },
  { id: "kavita", src: "kavita.ts" },
  { id: "suwayomi", src: "suwayomi.ts" },
  { id: "lanraragi", src: "lanraragi.ts" },
];

async function build(id: string, src: string, opening?: string): Promise<string> {
  const outdir = join(ROOT, ".build", id, "dist");
  const result = await Bun.build({
    entrypoints: [join(ROOT, "src", src)],
    outdir,
    target: "browser",
    format: "cjs",
    naming: "bridge.js",
    minify: false,
    sourcemap: "external",
    banner: opening ? `${opening}\n${CONSOLE_SHIM}` : CONSOLE_SHIM,
  });

  if (!result.success) {
    for (const log of result.logs) console.error(log);
    throw new AggregateError(result.logs, `${id} bridge build failed`);
  }
  return Bun.file(join(outdir, "bridge.js")).text();
}

const own = ownLicense(ROOT);
const all = new Map<string, Notice>();

for (const { id, src } of bridges) {
  const notices = noticesOf(await build(id, src), ROOT);
  for (const n of notices) all.set(`${n.name}@${n.version}`, n);
  await build(id, src, banner(`Comical bridge: ${id}. https://github.com/porksphere/comical-opds-bridges`, own, notices));
  console.log(`✓ built → .build/${id}/dist/bridge.js (${notices.length} packages' notices)`);
}

writeFileSync(
  join(ROOT, "THIRD_PARTY_NOTICES.md"),
  markdown(
    "The bridge bundles this registry serves (`bridges/**/bridge.js`) include the packages below.\n" +
      "Their licences ask for their notices to travel with every copy: each bundle built since this\n" +
      "file was added also carries them in its opening comment.\n\n" +
      "This file is written by `bun run build`. Don't edit it by hand.",
    [...all.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version)),
  ),
);

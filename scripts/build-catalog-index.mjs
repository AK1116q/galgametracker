// Build a lightweight metadata index for the lazy route-data loader.
// The `file` field must match the keys of `import.meta.glob("../data/**/*.route.json")`
// exactly (forward slashes, relative to `src/`), so the lazy loader can map each
// index entry back to its chunk. Order replicates the previous eager BUILTINS order.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const dataRoot = new URL("../data/", import.meta.url);

function list(subdir) {
  const dir = new URL(`${subdir}/`, dataRoot);
  return readdirSync(dir)
    .filter((name) => name.endsWith(".route.json"))
    .sort()
    .map((name) => ({
      file: `../data/${subdir}/${name}`,
      url: new URL(`${subdir}/${name}`, dataRoot),
    }));
}

function toMeta(entry) {
  const pack = JSON.parse(readFileSync(entry.url, "utf8"));
  return {
    id: pack.id,
    revision: pack.revision,
    synthetic: pack.synthetic,
    game: { id: pack.game.id, title: pack.game.title, aliases: pack.game.aliases },
    release: {
      id: pack.release.id,
      label: pack.release.label,
      locale: pack.release.locale,
    },
    routes: pack.routes.map((r) => ({
      id: r.id,
      safeLabel: r.safeLabel,
      requiredEndingIds: r.requiredEndingIds,
    })),
    endings: pack.endings.map((e) => ({ id: e.id, safeLabel: e.safeLabel })),
    file: entry.file,
  };
}

// `import.meta.glob` enumerates `data/**/*.route.json` in path order:
// catalog < examples < wa2, each directory sorted alphabetically.
const globOrder = [...list("catalog"), ...list("examples"), ...list("wa2")];

// Previous eager BUILTINS order was:
// [wa2/setsuna-cc, wa2/kazusa-coda, ...glob minus those two and demo, examples/demo]
const SETSUNA = "../data/wa2/setsuna-cc.route.json";
const KAZUSA = "../data/wa2/kazusa-coda.route.json";
const DEMO = "../data/examples/demo.route.json";
const setsuna = globOrder.find((e) => e.file === SETSUNA);
const kazusa = globOrder.find((e) => e.file === KAZUSA);
const demo = globOrder.find((e) => e.file === DEMO);
const extra = globOrder.filter((e) => e !== setsuna && e !== kazusa && e !== demo);

const ordered = [setsuna, kazusa, ...extra, demo].filter(Boolean).map(toMeta);

const out = new URL("../src/catalog-index.json", import.meta.url);
writeFileSync(out, JSON.stringify({ packs: ordered }, null, 2) + "\n");
console.log(`Wrote ${ordered.length} pack entries to src/catalog-index.json`);

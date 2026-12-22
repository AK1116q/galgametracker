import test from "node:test";
import assert from "node:assert/strict";
import pack from "../data/wa2/setsuna-cc.route.json" with { type: "json" };
import {
  emptyLibrary,
  validateBackup,
  mergeBackup,
  packKey,
  referencedPackKeys,
} from "../core/backup.mjs";

test("legacy backups remain readable and saved routes survive export/merge", () => {
  const old = emptyLibrary();
  assert.equal(validateBackup(old, [pack]), old);
  const item = {
    packKey: packKey(pack),
    routeId: pack.routes[0].id,
    at: "2026-09-18T00:00:00Z",
  };
  const incoming = { ...emptyLibrary(), favorites: [item], visits: [item] };
  const merged = mergeBackup(old, JSON.parse(JSON.stringify(incoming)), [pack]);
  assert.deepEqual(merged.favorites, [item]);
  assert.deepEqual(mergeBackup(merged, incoming, [pack]).visits, [item]);
  assert.throws(() =>
    validateBackup(
      { ...incoming, favorites: [{ ...item, routeId: "missing" }] },
      [pack],
    ),
  );
  assert.throws(() =>
    validateBackup({ ...incoming, favorites: [item, item] }, [pack]),
  );
});

test("reading bookmarks merge by recency, reject invalid nodes and never create progress", () => {
  const bookmark = {
    packKey: packKey(pack),
    routeId: pack.routes[0].id,
    choiceId: pack.routes[0].entryChoiceId,
    at: "2026-09-18T00:00:00Z",
  };
  const incoming = { ...emptyLibrary(), bookmarks: [bookmark] };
  const merged = mergeBackup(
    emptyLibrary(),
    JSON.parse(JSON.stringify(incoming)),
    [pack],
  );
  assert.deepEqual(merged.bookmarks, [bookmark]);
  assert.deepEqual(merged.sessions, []);
  assert.deepEqual(merged.completed, []);
  const newer = { ...bookmark, at: "2026-09-19T00:00:00Z" };
  assert.deepEqual(
    mergeBackup(merged, { ...incoming, bookmarks: [newer] }, [pack]).bookmarks,
    [newer],
  );
  assert.throws(() =>
    validateBackup(
      { ...incoming, bookmarks: [{ ...bookmark, choiceId: "missing" }] },
      [pack],
    ),
  );
});

test("local references retain exact revisions across all saved collections", () => {
  const keys = referencedPackKeys({
    packs: [{ id: "local", revision: 3 }],
    sessions: [{ packId: "game", revision: 2 }],
    completed: [{ packKey: "game@1" }],
    favorites: [{ packKey: "favorite@2" }],
    visits: [{ packKey: "visit@1" }, { packKey: "game@2" }],
    bookmarks: [{ packKey: "bookmark@1" }],
  });
  assert.deepEqual(
    keys,
    new Set([
      "local@3",
      "game@2",
      "game@1",
      "favorite@2",
      "visit@1",
      "bookmark@1",
    ]),
  );
  assert.equal(referencedPackKeys(emptyLibrary()).size, 0);
});

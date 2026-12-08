import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createSession,
  recordChoice,
  replay,
  skipChoice,
} from "../core/engine.mjs";
import { guidePath } from "../core/guide.mjs";

const pack = JSON.parse(
  readFileSync(
    new URL("../data/catalog/hoshizora-memoria.route.json", import.meta.url),
    "utf8",
  ),
);

test("hoshizora-memoria: every guide can be recorded and restored without bypassing prerequisites", () => {
  for (const route of pack.routes) {
    for (const missing of route.requiredEndingIds) {
      assert.throws(
        () =>
          createSession(
            pack,
            route.id,
            route.requiredEndingIds.filter((id) => id !== missing),
          ),
        /前置/,
      );
    }
    const path = guidePath(pack, route.id);
    for (const skipOptional of [false, true]) {
      let session = createSession(pack, route.id, route.requiredEndingIds);
      for (const node of path.nodes) {
        assert.equal(replay(pack, session).position.id, node.choice.id);
        session =
          skipOptional && node.choice.skipTo
            ? skipChoice(pack, session)
            : recordChoice(pack, session, node.optionId);
        session = JSON.parse(JSON.stringify(session));
      }
      assert.deepEqual(replay(pack, session).position, {
        kind: "ending",
        id: `${route.id}-end`,
      });
      assert.equal(session.completed, false);
    }
  }
});

test("hoshizora-memoria: seven heroine routes follow the documented unlock chain", () => {
  assert.deepEqual(
    pack.routes.map((r) => r.id),
    ["asuho", "isuzu", "komomo", "chinami", "kosame", "yume", "mare"],
  );
  const required = Object.fromEntries(
    pack.routes.map((r) => [r.id, r.requiredEndingIds]),
  );
  assert.deepEqual(required.asuho, []);
  assert.deepEqual(required.isuzu, []);
  assert.deepEqual(required.komomo, []);
  assert.deepEqual(required.chinami, ["isuzu-end"]);
  assert.deepEqual(required.kosame, ["komomo-end"]);
  assert.deepEqual(required.yume, [
    "asuho-end",
    "isuzu-end",
    "komomo-end",
    "chinami-end",
    "kosame-end",
  ]);
  assert.deepEqual(required.mare, ["yume-end"]);
  assert.deepEqual(
    pack.endings.map((e) => e.id),
    [
      "asuho-end",
      "isuzu-end",
      "komomo-end",
      "chinami-end",
      "kosame-end",
      "yume-end",
      "mare-end",
    ],
  );
  assert.ok(
    pack.notes.some((n) => n.includes("衣鈴") && n.includes("小桃")),
    "conditional-choice unlocks must be documented in notes",
  );
});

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
    new URL("../data/catalog/gsenjou-no-maou.route.json", import.meta.url),
    "utf8",
  ),
);

test("gsenjou-no-maou: every guide reaches its own ending", () => {
  for (const route of pack.routes) {
    const path = guidePath(pack, route.id);
    assert.deepEqual(path.destination, { kind: "ending", id: `${route.id}-end` });
    assert.ok(path.nodes.length > 0);
  }
});

test("gsenjou-no-maou: every guide can be recorded and restored without bypassing prerequisites", () => {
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

test("gsenjou-no-maou: true ending requires the three side heroines", () => {
  assert.deepEqual(
    pack.routes.map((r) => r.id),
    ["tsubaki", "kanon", "mizuha", "haru"],
  );
  assert.deepEqual(
    pack.routes.map((r) => r.requiredEndingIds),
    [[], [], [], ["tsubaki-end", "kanon-end", "mizuha-end"]],
  );
  assert.deepEqual(
    pack.endings.map((e) => e.id),
    ["tsubaki-end", "kanon-end", "mizuha-end", "haru-end"],
  );
  assert.ok(
    pack.notes.some((n) => n.includes("宇佐美春")),
    "true ending must be documented in notes",
  );
});

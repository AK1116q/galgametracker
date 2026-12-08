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
    new URL("../data/catalog/mashiroiro-symphony.route.json", import.meta.url),
    "utf8",
  ),
);

test("mashiroiro-symphony: every guide can be recorded and restored without bypassing prerequisites", () => {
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

test("mashiroiro-symphony: four heroine routes branch from the shared common route", () => {
  assert.deepEqual(
    pack.routes.map((r) => r.id),
    ["airi", "sakurano", "ange", "miu"],
  );
  assert.ok(pack.routes.every((r) => r.requiredEndingIds.length === 0));
  assert.deepEqual(
    pack.endings.map((e) => e.id),
    ["airi-end", "sakurano-end", "ange-end", "miu-end"],
  );
  assert.ok(
    pack.notes.some((n) => n.includes("晚餐菜单")),
    "the dinner-menu branch must be documented in notes",
  );
});

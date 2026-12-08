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
    new URL("../data/catalog/daitoshokan.route.json", import.meta.url),
    "utf8",
  ),
);

test("daitoshokan: every guide can be recorded and restored without bypassing prerequisites", () => {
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

test("daitoshokan: five main heroine routes and the TRUE heroine are documented", () => {
  assert.deepEqual(
    pack.routes.map((r) => r.id),
    ["tsugumi", "tamamo", "chiri", "kana", "nagi"],
  );
  assert.deepEqual(
    pack.endings.map((e) => e.id),
    [
      "tsugumi-end",
      "tamamo-end",
      "chiri-end",
      "kana-end",
      "nagi-end",
    ],
  );
  assert.ok(
    pack.notes.some((n) => n.includes("副角色") && n.includes("望月真帆")),
    "out-of-scope side heroines must be documented in notes",
  );
  assert.ok(
    pack.notes.some((n) => n.includes("二周目")),
    "TRUE route unlock condition must be documented in notes",
  );
  assert.ok(
    pack.sources.every((s) => s.kind === "public_reference") &&
      pack.sources.length >= 2,
    "at least two public references are required",
  );
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { guidePath } from "../core/guide.mjs";

function pack(game) {
  return JSON.parse(
    readFileSync(
      new URL(`../data/catalog/${game}.route.json`, import.meta.url),
    ),
  );
}

function prerequisites(game, id) {
  return pack(game).routes.find((route) => route.id === id).requiredEndingIds;
}

test("9-nine- episodes distinguish forced first runs, alternate endings and linear reading", () => {
  assert.deepEqual(prerequisites("nine-episode-1", "miyako"), ["first-end"]);
  assert.deepEqual(prerequisites("nine-episode-2", "sora"), []);
  for (const id of ["nine-episode-3", "nine-episode-4"]) {
    const story = pack(id);
    assert.equal(story.routes.length, 1);
    assert.ok(story.choices.every((step) => step.kind === "instruction"));
  }
});

test("optional short endings do not gate Sakura no Uta's final chapter", () => {
  assert.deepEqual(prerequisites("sakura-no-uta", "rina"), [
    "makoto-end",
    "rin-end",
  ]);
  assert.deepEqual(prerequisites("sakura-no-uta", "shizuku"), ["rina-end"]);
  assert.deepEqual(prerequisites("sakura-no-uta", "true"), ["shizuku-end"]);
  const story = pack("sakura-no-uta");
  const path = (id) => guidePath(story, id).nodes;
  assert.ok(path("makoto").some(({ choice }) => choice.skipTo));
  assert.ok(path("shizuku").every(({ choice }) => !choice.skipTo));
});

test("title menu unlocks include supporting routes when required", () => {
  const train = pack("maitetsu");
  assert.deepEqual(
    prerequisites("maitetsu", "grand").toSorted(),
    train.routes
      .filter((r) => r.id !== "grand")
      .map((r) => r.id + "-end")
      .sort(),
  );
  assert.deepEqual(prerequisites("kakenuke", "ritsu"), ["any-main-end"]);
  assert.deepEqual(prerequisites("kakenuke", "kikka"), [
    "hibiki-end",
    "riri-end",
    "shiori-end",
    "nagiko-end",
  ]);
  assert.deepEqual(prerequisites("tamayura-mirai", "shiro"), [
    "yukina-end",
    "midari-end",
    "hanako-end",
  ]);
});

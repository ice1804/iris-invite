import test from "node:test";
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { addWish, listWishes, slipSize } from "../lib/wish-store.mjs";

test("stores a wish and a slip without publishing the image", async () => {
  await rm(".pglite", { recursive: true, force: true });
  const before = await listWishes();
  assert.equal(before.length, 2);
  assert.equal(before[0].id, "mxika111j5y4");
  assert.equal(before[0].message, "ມັດແຂນລູກ");
  assert.equal(before[0].amount, 107749611);
  assert.equal(before[1].message, "ອວຍພອນລູກມີສຸຂະພາບແຂງແຮງ....");
  assert.equal(before[0].device, undefined);
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const saved = await addWish(
    { name: "ທົດສອບ", message: "ຄຳອວຍພອນທົດສອບ", amount: "20000", slip: "data:image/png;base64," + png },
    "abc123device"
  );
  assert.equal(saved.status, 201);
  assert.equal(saved.wishes[0].name, "ທົດສອບ");
  assert.equal(saved.wishes[0].amount, 20000);
  assert.equal(Object.hasOwn(saved.wishes[0], "slip"), false);
  const stored = await slipSize(saved.id);
  assert.equal(stored.type, "image/png");
  assert.ok(stored.bytes > 12);
  const again = await listWishes();
  assert.equal(again.length, 3);
  assert.equal(again[2].id, "mxik1m59ghcb");
});

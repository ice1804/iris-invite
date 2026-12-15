const test = require("node:test");
const assert = require("node:assert/strict");
const { createWish, publicWish, readSlip } = require("../lib/wishes.cjs");

const existing = [
  {
    id: "mxika111j5y4",
    name: "ພໍ່ໄອຣ໌",
    message: "ມັດແຂນລູກ",
    at: "2026-12-11T05:44:38.587Z",
    amount: 107749611,
    face: 0,
    tint: 0
  },
  {
    id: "mxik1m59ghcb",
    name: "ພໍ່ໄອຣ໌",
    message: "ອວຍພອນລູກມີສຸຂະພາບແຂງແຮງ....",
    at: "2026-12-11T05:38:06.045Z",
    face: 0,
    tint: 0
  }
];

test("keeps the two saved wishes and adds a new one", () => {
  const wishes = structuredClone(existing);
  const result = createWish(wishes, { name: " ແຂກ ", message: "ສຸຂະພາບແຂງແຮງ", amount: "50,000" }, "device-a");
  assert.equal(result.status, 201);
  assert.equal(result.wish.amount, 50000);
  assert.equal(result.wish.face, 1);
  assert.equal(wishes[1].id, "mxika111j5y4");
  assert.equal(wishes[2].message, "ອວຍພອນລູກມີສຸຂະພາບແຂງແຮງ....");
  const pub = publicWish(result.wish);
  assert.equal(pub.device, undefined);
  assert.equal(pub.slip, undefined);
});

test("same guest keeps the same face", () => {
  const wishes = structuredClone(existing);
  const first = createWish(wishes, { name: "ແຂກ", message: "ອວຍພອນໜຶ່ງ" }, "device-a");
  const second = createWish(wishes, { name: "ແຂກ", message: "ອວຍພອນສອງ" }, "device-a");
  assert.equal(second.wish.face, first.wish.face);
});

test("rejects an empty wish and accepts a small slip", () => {
  const wishes = structuredClone(existing);
  const rejected = createWish(wishes, { name: " ", message: "" }, "device-a");
  assert.equal(rejected.status, 400);
  assert.equal(wishes.length, 2);
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64"
  );
  const slip = readSlip("data:image/png;base64," + png.toString("base64"));
  assert.equal(slip.type, "image/png");
  assert.ok(slip.buf.length > 12);
});

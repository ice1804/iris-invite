const crypto = require("crypto");

const MAX_WISHES = 500;
const MAX_PER_DEVICE = 30;
const DEVICE_WINDOW_MS = 10 * 60 * 1000;

function clean(value, max) {
  return String(value || "").replace(/[\u0000-\u001F]/g, "").trim().slice(0, max);
}

function cleanAmount(value) {
  const digits = String(value || "").replace(/[^\d.]/g, "");
  if (!digits) return null;
  const amount = Number(digits);
  if (!Number.isFinite(amount) || amount < 1 || amount > 100000000000) return null;
  return Math.round(amount);
}

function deviceKey(ip) {
  return crypto.createHash("sha256").update(String(ip)).digest("hex").slice(0, 16);
}

function stampLooks(wishes) {
  let changed = false;
  const used = new Set();
  const byName = new Map();
  wishes.slice().reverse().forEach((item) => {
    if (Number.isInteger(item.face) && Number.isInteger(item.tint)) {
      used.add(item.face);
      if (!byName.has(item.name)) byName.set(item.name, item.face);
      return;
    }
    changed = true;
    if (byName.has(item.name)) {
      item.face = byName.get(item.name);
      item.tint = item.face;
      return;
    }
    let face = 0;
    while (used.has(face)) face += 1;
    item.face = face;
    item.tint = face;
    used.add(face);
    byName.set(item.name, face);
  });
  return changed;
}

function lookFor(wishes, device, name) {
  const known = wishes.find((item) => item.device === device && Number.isInteger(item.face));
  if (known) return { face: known.face, tint: Number.isInteger(known.tint) ? known.tint : known.face };
  const adopted = wishes.find((item) => !item.device && item.name === name && Number.isInteger(item.face));
  if (adopted) {
    wishes.forEach((item) => {
      if (!item.device && item.name === name && item.face === adopted.face) item.device = device;
    });
    return { face: adopted.face, tint: Number.isInteger(adopted.tint) ? adopted.tint : adopted.face };
  }
  const used = new Set(wishes.filter((item) => Number.isInteger(item.face)).map((item) => item.face));
  let face = 0;
  while (used.has(face)) face += 1;
  return { face, tint: face };
}

function publicWish(item) {
  const face = Number.isInteger(item.face) ? item.face : Number(item.face);
  const tint = Number.isInteger(item.tint) ? item.tint : Number(item.tint);
  const wish = {
    id: item.id,
    name: item.name,
    message: item.message,
    at: item.at instanceof Date ? item.at.toISOString() : item.at,
    face: Number.isInteger(face) ? face : 0,
    tint: Number.isInteger(tint) ? tint : 0
  };
  if (item.amount) {
    const amount = Number(item.amount);
    if (Number.isFinite(amount) && amount >= 1) wish.amount = Math.round(amount);
  }
  return wish;
}

function readSlip(dataUrl) {
  const match = String(dataUrl || "").match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  const buf = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  if (buf.length < 12 || buf.length > 4 * 1024 * 1024) return null;
  const kind = match[1] === "png" ? "png" : match[1] === "webp" ? "webp" : "jpg";
  const hex = buf.subarray(0, 12).toString("hex");
  const ok = kind === "png"
    ? hex.startsWith("89504e47")
    : kind === "webp"
      ? buf.subarray(0, 4).toString() === "RIFF"
      : hex.startsWith("ffd8");
  if (!ok) return null;
  const type = kind === "png" ? "image/png" : kind === "webp" ? "image/webp" : "image/jpeg";
  return { buf, ext: "." + kind, type };
}

function createWish(wishes, body, device, options) {
  const limitDevice = !options || options.limitDevice !== false;
  if (!body || typeof body !== "object") {
    return { status: 400, error: "ຂໍ້ຄວາມບໍ່ຖືກຕ້ອງ" };
  }
  const name = clean(body.name, 40);
  const message = clean(body.message, 280);
  const amount = cleanAmount(body.amount);
  if (!name || !message) {
    return { status: 400, error: "ກະລຸນາໃສ່ຊື່ ແລະ ຄຳອວຍພອນ" };
  }
  if (wishes.length >= MAX_WISHES) {
    return { status: 429, error: "ຄຳອວຍພອນເຕັມແລ້ວ" };
  }
  if (limitDevice && device) {
    const now = Date.now();
    const recent = wishes.filter((item) => item.device === device && now - Date.parse(item.at) < DEVICE_WINDOW_MS).length;
    if (recent >= MAX_PER_DEVICE) {
      return { status: 429, error: "ສົ່ງຫຼາຍເກີນໄປ ລອງໃໝ່ອີກຈັກນາທີ" };
    }
  }
  const slip = readSlip(body.slip);
  stampLooks(wishes);
  const look = lookFor(wishes, device, name);
  const now = Date.now();
  const wish = {
    id: now.toString(36) + Math.random().toString(36).slice(2, 6),
    name,
    message,
    at: new Date(now).toISOString(),
    device,
    face: look.face,
    tint: look.tint
  };
  if (amount) wish.amount = amount;
  wishes.unshift(wish);
  return { status: 201, wish, slip, wishes };
}

module.exports = {
  MAX_WISHES,
  clean,
  cleanAmount,
  deviceKey,
  stampLooks,
  lookFor,
  publicWish,
  readSlip,
  createWish
};

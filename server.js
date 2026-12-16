const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const root = __dirname;
const wishesFile = path.join(root, "wishes.json");
const slipsDir = path.join(root, "slips");
const port = Number(process.env.PORT) || 5500;

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
  ".svg": "image/svg+xml"
};

function readWishes() {
  try {
    const data = JSON.parse(fs.readFileSync(wishesFile, "utf8"));
    return Array.isArray(data) ? data : [];
  } catch (error) {
    return [];
  }
}

let writing = Promise.resolve();
function saveWishes(list) {
  writing = writing.then(() => fs.promises.writeFile(wishesFile, JSON.stringify(list, null, 2), "utf8"));
  return writing;
}

function awaitSave(list) {
  saveWishes(list).catch(() => {});
}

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

function clientIp(request) {
  const forwarded = request.headers["x-forwarded-for"];
  let ip = forwarded ? String(forwarded).split(",")[0].trim() : (request.socket.remoteAddress || "");
  ip = ip.replace(/^::ffff:/, "");
  if (ip === "::1") ip = "127.0.0.1";
  return ip || "unknown";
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
  if (known) return { face: known.face, tint: known.tint };
  const adopted = wishes.find((item) => !item.device && item.name === name && Number.isInteger(item.face));
  if (adopted) {
    wishes.forEach((item) => {
      if (!item.device && item.name === name && item.face === adopted.face) item.device = device;
    });
    return { face: adopted.face, tint: adopted.tint };
  }
  const used = new Set(wishes.filter((item) => Number.isInteger(item.face)).map((item) => item.face));
  let face = 0;
  while (used.has(face)) face += 1;
  return { face, tint: face };
}

function publicWish(item) {
  const wish = {
    id: item.id,
    name: item.name,
    message: item.message,
    at: item.at,
    face: Number.isInteger(item.face) ? item.face : 0,
    tint: Number.isInteger(item.tint) ? item.tint : 0
  };
  if (item.amount) wish.amount = item.amount;
  return wish;
}

function readSlip(dataUrl) {
  const match = String(dataUrl || "").match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  const buf = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  if (!buf.length || buf.length > 4 * 1024 * 1024) return null;
  const kind = match[1] === "png" ? "png" : match[1] === "webp" ? "webp" : "jpg";
  const hex = buf.subarray(0, 12).toString("hex");
  const ok = kind === "png"
    ? hex.startsWith("89504e47")
    : kind === "webp"
      ? buf.subarray(0, 4).toString() === "RIFF"
      : hex.startsWith("ffd8");
  return ok ? { buf, ext: "." + kind } : null;
}

function sendJson(response, status, body) {
  const data = JSON.stringify(body);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(data);
}

function serveFile(request, response, filePath) {
  fs.stat(filePath, (error, stat) => {
    if (error || !stat.isFile()) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }
    const type = types[path.extname(filePath).toLowerCase()] || "application/octet-stream";
    const range = request.headers.range;
    if (range && (type.startsWith("video/") || type.startsWith("audio/"))) {
      const parts = range.replace(/bytes=/, "").split("-");
      const start = Number(parts[0]);
      const end = parts[1] ? Number(parts[1]) : stat.size - 1;
      if (!Number.isFinite(start) || start < 0 || start >= stat.size) {
        response.writeHead(416, { "Content-Range": "bytes */" + stat.size });
        response.end();
        return;
      }
      const safeEnd = Math.min(end, stat.size - 1);
      response.writeHead(206, {
        "Content-Type": type,
        "Content-Range": "bytes " + start + "-" + safeEnd + "/" + stat.size,
        "Accept-Ranges": "bytes",
        "Content-Length": safeEnd - start + 1,
        "Cache-Control": "no-cache"
      });
      fs.createReadStream(filePath, { start, end: safeEnd }).pipe(response);
      return;
    }
    response.writeHead(200, {
      "Content-Type": type,
      "Content-Length": stat.size,
      "Cache-Control": "no-cache",
      "Accept-Ranges": "bytes"
    });
    fs.createReadStream(filePath).pipe(response);
  });
}

function onRequest(request, response) {
  const url = new URL(request.url, "http://127.0.0.1");
  if (url.pathname === "/api/wishes" && request.method === "GET") {
    const wishes = readWishes();
    if (stampLooks(wishes)) awaitSave(wishes);
    sendJson(response, 200, wishes.map(publicWish));
    return;
  }
  if (url.pathname === "/api/wishes" && request.method === "POST") {
    const chunks = [];
    let size = 0;
    let tooBig = false;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > 5000000) {
        tooBig = true;
        request.destroy();
      } else chunks.push(chunk);
    });
    request.on("error", () => {});
    request.on("end", async () => {
      if (tooBig) {
        sendJson(response, 413, { error: "ຮູບສະລິບໃຫຍ່ເກີນໄປ" });
        return;
      }
      let body = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch (error) {
        sendJson(response, 400, { error: "ຂໍ້ຄວາມບໍ່ຖືກຕ້ອງ" });
        return;
      }
      const name = clean(body.name, 40);
      const message = clean(body.message, 280);
      const amount = cleanAmount(body.amount);
      if (!name || !message) {
        sendJson(response, 400, { error: "ກະລຸນາໃສ່ຊື່ ແລະ ຄຳອວຍພອນ" });
        return;
      }
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const slip = readSlip(body.slip);
      if (slip) {
        await fs.promises.mkdir(slipsDir, { recursive: true });
        await fs.promises.writeFile(path.join(slipsDir, id + slip.ext), slip.buf);
      }
      const wishes = readWishes();
      stampLooks(wishes);
      const look = lookFor(wishes, deviceKey(clientIp(request)), name);
      const wish = {
        id,
        name,
        message,
        at: new Date().toISOString(),
        device: deviceKey(clientIp(request)),
        face: look.face,
        tint: look.tint
      };
      if (amount) wish.amount = amount;
      wishes.unshift(wish);
      await saveWishes(wishes);
      sendJson(response, 201, wishes.map(publicWish));
    });
    return;
  }
  const relative = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  let filePath = path.normalize(path.join(root, relative));
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, "index.html");
  }
  const slipsRoot = slipsDir.toLowerCase();
  const lowerFile = filePath.toLowerCase();
  const hidden = lowerFile === wishesFile.toLowerCase();
  if (hidden || !lowerFile.startsWith(root.toLowerCase()) || lowerFile === slipsRoot || lowerFile.startsWith(slipsRoot + path.sep)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }
  serveFile(request, response, filePath);
}

const host = process.env.HOST || "0.0.0.0";
function listen(p) {
  const instance = http.createServer(onRequest);
  instance.on("error", (error) => {
    console.error("port " + p + " " + error.code);
  });
  instance.listen(p, host, () => {
    console.log("ready http://" + host + ":" + p);
  });
}
listen(port);
if (port !== 80) listen(80);

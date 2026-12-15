const http = require("http");
const fs = require("fs");
const path = require("path");
const { createWish, deviceKey, publicWish, stampLooks } = require("./lib/wishes.cjs");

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

function clientIp(request) {
  const forwarded = request.headers["x-forwarded-for"];
  let ip = forwarded ? String(forwarded).split(",")[0].trim() : (request.socket.remoteAddress || "");
  ip = ip.replace(/^::ffff:/, "");
  if (ip === "::1") ip = "127.0.0.1";
  return ip || "unknown";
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
      const wishes = readWishes();
      const ip = clientIp(request);
      const result = createWish(wishes, body, deviceKey(ip), { limitDevice: ip !== "unknown" });
      if (result.status !== 201) {
        sendJson(response, result.status, { error: result.error });
        return;
      }
      if (result.slip) {
        await fs.promises.mkdir(slipsDir, { recursive: true });
        await fs.promises.writeFile(path.join(slipsDir, result.wish.id + result.slip.ext), result.slip.buf);
      }
      await saveWishes(wishes);
      sendJson(response, 201, wishes.map(publicWish));
    });
    return;
  }
  const relative = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const filePath = path.normalize(path.join(root, relative));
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

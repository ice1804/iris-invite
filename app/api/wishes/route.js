import { deviceKey } from "../../../lib/wishes.cjs";
import { addWish, listWishes } from "../../../lib/wish-store.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 5000000;

function json(status, body) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" }
  });
}

function clientIp(request) {
  const forwarded = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "";
  let ip = forwarded.split(",")[0].trim();
  ip = ip.replace(/^::ffff:/, "");
  if (ip === "::1") ip = "127.0.0.1";
  return ip || "unknown";
}

function sameSite(request) {
  const site = request.headers.get("sec-fetch-site");
  if (!site) return true;
  return site === "same-origin" || site === "none";
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  try {
    return json(200, await listWishes());
  } catch (error) {
    console.error("wish list failed");
    return json(500, { error: "ບັນທຶກບໍ່ໄດ້" });
  }
}

export async function POST(request) {
  if (!sameSite(request)) return json(403, { error: "ສົ່ງບໍ່ໄດ້" });
  const declared = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(declared) && declared > MAX_BODY) {
    return json(413, { error: "ຮູບສະລິບໃຫຍ່ເກີນໄປ" });
  }
  let raw = "";
  try {
    raw = await request.text();
  } catch (error) {
    return json(400, { error: "ຂໍ້ຄວາມບໍ່ຖືກຕ້ອງ" });
  }
  if (raw.length > MAX_BODY) return json(413, { error: "ຮູບສະລິບໃຫຍ່ເກີນໄປ" });
  let body = null;
  try {
    body = JSON.parse(raw);
  } catch (error) {
    return json(400, { error: "ຂໍ້ຄວາມບໍ່ຖືກຕ້ອງ" });
  }
  const ip = clientIp(request);
  try {
    const result = await addWish(body, deviceKey(ip), { limitDevice: ip !== "unknown" });
    if (result.status !== 201) return json(result.status, { error: result.error });
    return json(201, result.wishes);
  } catch (error) {
    console.error("wish save failed");
    return json(500, { error: "ບັນທຶກບໍ່ໄດ້" });
  }
}

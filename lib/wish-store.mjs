import { createWish, publicWish, stampLooks } from "./wishes.cjs";
import { transaction } from "./db.mjs";

const SLIP_CAP = 200;

function rowToItem(row) {
  const at = row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString();
  const item = {
    id: row.id,
    name: row.name,
    message: row.message,
    at,
    device: row.device || "",
    face: Number(row.face),
    tint: Number(row.tint)
  };
  if (row.amount != null && row.amount !== "") item.amount = Number(row.amount);
  return item;
}

async function load(q) {
  const rows = await q(
    "select id, name, message, amount, created_at, device, face, tint from wishes order by created_at desc, id desc",
    []
  );
  return rows.map(rowToItem);
}

export async function listWishes() {
  return transaction(async (q) => {
    const wishes = await load(q);
    if (stampLooks(wishes)) {
      for (const item of wishes) {
        await q("update wishes set face = $2, tint = $3 where id = $1", [item.id, item.face, item.tint]);
      }
    }
    return wishes.map(publicWish);
  });
}

export async function addWish(body, device, options) {
  return transaction(async (q) => {
    const wishes = await load(q);
    const before = new Map(wishes.map((item) => [item.id, {
      device: item.device || null,
      face: item.face,
      tint: item.tint
    }]));
    const result = createWish(wishes, body, device, options);
    if (result.status !== 201) return { status: result.status, error: result.error };
    let slip = result.slip;
    if (slip) {
      const counts = await q("select count(*)::int as n from wishes where slip_bytes is not null", []);
      if (Number(counts[0]?.n || 0) >= SLIP_CAP) slip = null;
    }
    const wish = result.wish;
    await q(
      `insert into wishes (id, name, message, amount, created_at, device, face, tint, slip_bytes, slip_type)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        wish.id,
        wish.name,
        wish.message,
        wish.amount || null,
        wish.at,
        wish.device || null,
        wish.face,
        wish.tint,
        slip ? slip.buf : null,
        slip ? slip.type : null
      ]
    );
    for (const item of wishes) {
      if (item.id === wish.id) continue;
      const prev = before.get(item.id);
      const deviceNow = item.device || null;
      if (!prev || prev.device !== deviceNow || prev.face !== item.face || prev.tint !== item.tint) {
        await q("update wishes set device = $2, face = $3, tint = $4 where id = $1", [
          item.id,
          deviceNow,
          item.face,
          item.tint
        ]);
      }
    }
    return { status: 201, wishes: wishes.map(publicWish), id: wish.id };
  });
}

export async function slipSize(id) {
  const rows = await transaction(async (q) => q(
    "select octet_length(slip_bytes) as n, slip_type from wishes where id = $1",
    [id]
  ));
  return { bytes: Number(rows[0]?.n || 0), type: rows[0]?.slip_type || null };
}

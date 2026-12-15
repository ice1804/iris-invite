create table if not exists wishes (
  id text primary key,
  name text not null,
  message text not null,
  amount bigint,
  created_at timestamptz not null,
  device text,
  face integer not null default 0,
  tint integer not null default 0,
  slip_bytes bytea,
  slip_type text
);

create index if not exists wishes_created_at_idx on wishes (created_at desc);

insert into wishes (id, name, message, amount, created_at, face, tint)
values
  ('mxika111j5y4', $wish$ພໍ່ໄອຣ໌$wish$, $wish$ມັດແຂນລູກ$wish$, 107749611, '2026-12-11T05:44:38.587Z', 0, 0),
  ('mxik1m59ghcb', $wish$ພໍ່ໄອຣ໌$wish$, $wish$ອວຍພອນລູກມີສຸຂະພາບແຂງແຮງ....$wish$, null, '2026-12-11T05:38:06.045Z', 0, 0)
on conflict (id) do nothing;

import { assertEquals } from "jsr:@std/assert@1";

// atribuicao.ts importa db.ts, que exige DATABASE_URL ao carregar; nada aqui conecta.
if (!Deno.env.get("DATABASE_URL")) Deno.env.set("DATABASE_URL", "postgres://teste:teste@127.0.0.1:1/teste");
const { extractUtmDoDeal, normalizeCanal } = await import("./atribuicao.ts");

Deno.test("códigos do {{site_source_name}} do Meta viram meta", () => {
  for (const origem of ["wa", "an", "msg", "WA", " an "]) assertEquals(normalizeCanal(origem), "meta", origem);
});

Deno.test("fb e ig seguem como antes", () => {
  assertEquals(normalizeCanal("fb"), "meta");
  assertEquals(normalizeCanal("ig"), "instagram");
});

Deno.test("whatsapp por extenso (consultor, disparo) não vira meta", () => {
  assertEquals(normalizeCanal("whatsapp"), "whatsapp");
});

Deno.test("deal com origem-utm=wa sai como meta", () => {
  const r = extractUtmDoDeal({ custom_fields: { "origem-utm": "wa", "canal-utm": "paid" } });
  assertEquals([r.utm_source, r.utm_medium], ["meta", "paid-social"]);
});

Deno.test("023: as duas coortes agrupam wa/an/msg em meta e preservam o resto", async () => {
  const { PGlite } = await import("npm:@electric-sql/pglite@0.2.17");
  const ler = (p: string) => Deno.readTextFileSync(new URL(p, import.meta.url)).replace(/\r\n/g, "\n");
  const view = (sql: string, nome: string) =>
    sql.match(new RegExp(`CREATE VIEW public\\.${nome} AS[\\s\\S]*?;\\n`))![0];
  const db = new PGlite();
  try {
    await db.exec(`
      create table public.integradores (id int, cnpj text, numero_pedidos int, ltv_total numeric,
        data_primeira_compra timestamptz, data_ultima_compra timestamptz);
      create table public.sessions (integrador_id int, utm_source text, utm_medium text, created_at timestamptz);
      create table public.vw_pedidos_confirmados (cnpj text, valor_erp numeric, potencia_kwp numeric, data_ganho date);
    `);
    await db.exec(view(ler("../supabase/migrations/013_coorte_por_canal.sql"), "vw_coorte_captacao"));
    await db.exec(view(ler("../supabase/migrations/014_ltv_confirmado_duas_fontes.sql"), "vw_ltv_confirmado_por_canal"));
    for (const [i, s] of ["wa", "an", "msg", "fb", "ig", "google", "whatsapp"].entries()) {
      await db.query("insert into public.integradores (id, cnpj) values ($1, $2)", [i, String(i)]);
      await db.query("insert into public.sessions values ($1, $2, 'paid', '2026-12-10')", [i, s]);
    }
    const canais = async (v: string, n: string) =>
      (await db.query<{ c: string }>(`select canal || ':' || sum(${n}) as c from public.${v} group by canal order by canal`))
        .rows.map((r) => r.c);
    assertEquals(await canais("vw_coorte_captacao", "integradores"),
      ["an:1", "google:1", "instagram:1", "meta:1", "msg:1", "wa:1", "whatsapp:1"]);

    await db.exec(ler("./migrations/023_origem_meta_wa_an_msg.sql"));
    const esperado = ["google:1", "instagram:1", "meta:4", "whatsapp:1"];
    assertEquals(await canais("vw_coorte_captacao", "integradores"), esperado);
    assertEquals(await canais("vw_ltv_confirmado_por_canal", "leads"), esperado);
  } finally {
    await db.close();
  }
});

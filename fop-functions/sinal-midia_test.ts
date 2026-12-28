// Testes da regra que decide se um evento de CRM vai para a Meta.
// Rodar: deno test fop-functions/sinal-midia_test.ts
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { decidirEnvioCrm, EVENTOS_COM_FORM } from "./sinal-midia.ts";

Deno.test("UTM no deal ou sessão anterior: envia qualquer evento (regra antiga)", () => {
  for (const fonte of ["crm_utm", "sessao_anterior"]) {
    for (const ev of ["Contact", "Schedule", "AddToCart", "Purchase", "PurchaseRecorrente", "OportunidadePerdida"]) {
      assertEquals(decidirEnvioCrm({ evento: ev, fonte, temFormRecente: false }).envia, true);
    }
  }
});

Deno.test("sem origem e sem formulário: barra (regra antiga)", () => {
  const d = decidirEnvioCrm({ evento: "Schedule", fonte: "sem_origem", temFormRecente: false });
  assertEquals(d, { envia: false, motivo: "sem_sinal_midia" });
});

Deno.test("formulário nos 90 dias: libera lead qualificado e 1ª compra", () => {
  for (const ev of ["Schedule", "Purchase"]) {
    const d = decidirEnvioCrm({ evento: ev, fonte: "sem_origem", temFormRecente: true });
    assertEquals(d, { envia: true, motivo: "form_90d" });
  }
});

Deno.test("formulário NÃO libera recompra, perda, contato nem proposta", () => {
  for (const ev of ["PurchaseRecorrente", "OportunidadePerdida", "Contact", "AddToCart"]) {
    const d = decidirEnvioCrm({ evento: ev, fonte: "deal_source", temFormRecente: true });
    assertEquals(d.envia, false, ev);
  }
});

Deno.test("trava desligada por env: envia tudo (comportamento já existente)", () => {
  const d = decidirEnvioCrm({
    evento: "PurchaseRecorrente", fonte: "sem_origem", temFormRecente: false, exigirSinal: false,
  });
  assertEquals(d.envia, true);
});

Deno.test("regra do formulário desligada por env: volta à regra antiga", () => {
  const d = decidirEnvioCrm({
    evento: "Schedule", fonte: "sem_origem", temFormRecente: true, usarForm: false,
  });
  assertEquals(d, { envia: false, motivo: "sem_sinal_midia" });
});

Deno.test("só Schedule e Purchase usam a regra do formulário", () => {
  assertEquals([...EVENTOS_COM_FORM].sort(), ["Purchase", "Schedule"]);
});

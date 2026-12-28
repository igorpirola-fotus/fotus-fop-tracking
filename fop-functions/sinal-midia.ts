// sinal-midia.ts — decide se um evento de CRM vai para a Meta/GA4.
//
// Regra antiga (mantida): só vai quem tem sinal de mídia NO PRÓPRIO negócio
// (UTM no deal ou sessão do site anterior a ele). Isso impede que a recompra de
// carteira e a prospecção interna virem "conversão da mídia".
//
// Regra nova (Igor, 28/dez/2026): empresa que PREENCHEU o formulário do site
// nos 90 dias antes do negócio também conta, mas só para lead qualificado
// (Schedule) e 1ª compra (Purchase). Medido em 30 dias até 28/dez: ~14 Schedule
// e ~15 Purchase por mês eram barrados mesmo vindo de formulário, porque o lead
// chegou sem UTM (site novo sem GTM, botão sem UTM, acesso direto).
// Recompra, perda, contato e proposta continuam exigindo o sinal de mídia.
//
// Rollback: env RD_SYNC_CAPI_FORM_90D=false volta à regra antiga.

export const EVENTOS_COM_FORM: ReadonlySet<string> = new Set(["Schedule", "Purchase"]);

/** Janela do formulário antes da criação do negócio. */
export const JANELA_FORM_DIAS = 90;

export interface DecisaoEnvio {
  envia: boolean;
  /** crm_utm | sessao_anterior | form_90d | trava_desligada | sem_sinal_midia */
  motivo: string;
}

export function decidirEnvioCrm(p: {
  evento: string;
  fonte: string;
  temFormRecente: boolean;
  exigirSinal?: boolean;
  usarForm?: boolean;
}): DecisaoEnvio {
  const exigirSinal = p.exigirSinal ?? true;
  const usarForm = p.usarForm ?? true;

  if (p.fonte === "crm_utm" || p.fonte === "sessao_anterior") {
    return { envia: true, motivo: p.fonte };
  }
  if (!exigirSinal) return { envia: true, motivo: "trava_desligada" };
  if (usarForm && p.temFormRecente && EVENTOS_COM_FORM.has(p.evento)) {
    return { envia: true, motivo: "form_90d" };
  }
  return { envia: false, motivo: "sem_sinal_midia" };
}

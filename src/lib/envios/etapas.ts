import type { EnvioMeli } from "@/lib/dados/envios-meli";
import type { StatusManual } from "./reputacao";

/** Onde o pedido está no caminho até o comprador. */
export type Etapa = "pendentes" | "enviados" | "caminho" | "entregues" | "voltou" | "todos";

const brasilia = (iso: string) => new Date(Date.parse(iso) - 3 * 3600_000).toISOString();

/** O Meli manda; sem baixa no Meli, vale o que a logística marcou. */
export function etapaDe(e: EnvioMeli, manual?: StatusManual): Exclude<Etapa, "todos"> {
  if (e.meli?.status === "nao_entregue") return "voltou";
  if (e.meli?.status === "entregue" || manual === "entregue") return "entregues";
  if (e.meli) return "caminho";
  return e.saiu || manual === "despachado" ? "enviados" : "pendentes";
}
/** Chegou depois da previsão, ou passou dela sem chegar. Nulo sem previsão. */
export function entregaAtrasada(e: EnvioMeli, hoje: string): boolean | null {
  if (!e.entrega || !e.meli || e.meli.status === "nao_entregue") return null;
  if (e.meli.status === "entregue") return e.meli.entregueEm ? brasilia(e.meli.entregueEm).slice(0, 10) > e.entrega : null;
  return hoje > e.entrega;
}

/**
 * Desempenho em envios do Mercado Envios 1 (Métricas › Envios do Meli). A API
 * não o devolve: a reputação traz 0 atrasos. O Meli conta cada envio na semana
 * (segunda a domingo) da previsão de entrega, e incorreto é passar dela. Abaixo
 * de 90% de corretos a exposição fica muito ruim. Conferido com o painel em
 * 03/12/2026: 2 de 5 = 40%.
 */
export const META_ENVIOS_ME1 = 90;
export function desempenhoMe1(envios: EnvioMeli[], hoje: string) {
  const seg = new Date(hoje + "T12:00:00Z");
  seg.setUTCDate(seg.getUTCDate() - ((seg.getUTCDay() + 6) % 7));
  const inicio = seg.toISOString().slice(0, 10);
  seg.setUTCDate(seg.getUTCDate() + 6);
  const fim = seg.toISOString().slice(0, 10);
  const r = { inicio, fim, vencidos: 0, incorretos: 0, aVencer: 0 };
  for (const e of envios) {
    if (e.logistica !== "me1" || e.cancelada || !e.entrega || e.entrega < inicio || e.entrega > fim) continue;
    const late = e.meli ? entregaAtrasada(e, hoje) : hoje > e.entrega;
    if (late == null) continue;
    /* O que vence de hoje em diante só entra na conta do Meli quando o dia fecha. */
    if (e.entrega >= hoje) r.aVencer++;
    else { r.vencidos++; if (late) r.incorretos++; }
  }
  return r;
}

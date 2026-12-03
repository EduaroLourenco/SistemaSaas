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

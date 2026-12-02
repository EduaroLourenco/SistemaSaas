/**
 * Vários canais somados no navegador.
 *
 * A lista de canais da tela mistura o CANAL ("Mercado Livre", que `agrupa`)
 * e as CONTAS dele. Somar o que está marcado sem olhar isso contaria a conta
 * duas vezes quando o canal também está marcado.
 */
import { somar, type MesAnual } from "@/mock/anual";

type Canal = { id: string; nome: string; agrupa?: string[] };

/** As contas cobertas pela seleção. Nulo = nada marcado = todos. */
export function contasDaSelecao(sel: string[], canais: Canal[]): Set<string> | null {
  if (!sel.length) return null;
  return new Set(sel.flatMap((id) => canais.find((c) => c.id === id)?.agrupa ?? [id]));
}

/**
 * Os itens cuja soma dá a seleção, sem repetição: canal com todas as contas
 * marcadas vira o canal (é onde a meta dele mora); tudo marcado vira "todos".
 */
export function itensDaSelecao(sel: string[], canais: Canal[]): string[] {
  const contas = contasDaSelecao(sel, canais);
  if (!contas) return ["todos"];
  const grupos = canais.filter((c) => c.agrupa?.length && c.agrupa.every((x) => contas.has(x)));
  const cobertas = new Set(grupos.flatMap((g) => g.agrupa!));
  const soltas = [...contas].filter((id) => !cobertas.has(id));
  if (canais.length && canais.filter((c) => !c.agrupa).every((c) => contas.has(c.id))) return ["todos"];
  return [...grupos.map((g) => g.id), ...soltas];
}

export function nomeDaSelecao(sel: string[], canais: Canal[]): string {
  return sel.length ? sel.map((id) => canais.find((c) => c.id === id)?.nome ?? id).join(" + ") : "Todos os canais";
}

/** O ano da seleção, mês a mês. */
export function somarSeriesAnuais(
  sel: string[],
  canais: Canal[],
  series: Record<string, MesAnual[]>
): MesAnual[] {
  const itens = itensDaSelecao(sel, canais).filter((id) => series[id]);
  if (itens.length === 1) return series[itens[0]];
  const emGrupo = new Set(canais.flatMap((c) => c.agrupa ?? []));
  return (series.todos ?? []).map((molde, m) => ({
    ...somar(
      // Conta solta de um canal com várias não tem meta própria: o realizado
      // dela também não entra no atingimento, senão o % passaria do real.
      itens.map((id) => (emGrupo.has(id) ? { ...series[id][m], receitaMeta: 0 } : series[id][m])),
      molde.rotulo,
      molde.rotuloLongo
    ),
    mes: molde.mes,
    visitaDoMes: itens.some((id) => series[id][m].visitaDoMes) || undefined,
  }));
}

/** O ano anterior da seleção. */
export function somarAnterior(
  sel: string[],
  canais: Canal[],
  anterior: Record<string, { receita: number; pedidos: number }>
): { receita: number; pedidos: number } {
  return itensDaSelecao(sel, canais).reduce(
    (s, id) => ({
      receita: s.receita + (anterior[id]?.receita ?? 0),
      pedidos: s.pedidos + (anterior[id]?.pedidos ?? 0),
    }),
    { receita: 0, pedidos: 0 }
  );
}

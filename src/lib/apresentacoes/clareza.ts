import type { Cena, Manifesto, Ponto } from "./contrato";

/**
 * Deixa legível uma edição já guardada, sem regravar nada: SKU ganha o nome,
 * o Mercado Livre abre por conta e efeito de base pequena sai do gráfico.
 */

/** Acima disto a base de comparação era pequena demais (mesmo corte dos gatilhos). */
export const EFEITO_MAXIMO = 150;
export const rotuloSku = (sku: string, nome?: string | null, n = 140) =>
 [sku === "—" ? "" : sku, nome].filter(Boolean).join(" · ").slice(0, n);

const FONTES: [RegExp, string][] = [
 [/vendas_diarias/g, "vendas diárias"], [/pedido_itens/g, "itens de pedidos"], [/promocoes_canal/g, "promoções lidas da API"],
 [/planejamento_itens/g, "Planejamento da Gerizo"], [/campanha_itens/g, "planilhas processadas na Gerizo"],
 [/anuncio_desempenho_diario/g, "visitas por anúncio"], [/metas_diarias/g, "metas"], [/pending\/started/g, "ativas ou agendadas"],
];
const simples = (s: string) => FONTES.reduce((t, [de, para]) => t.replace(de, para), s);

/** "PA1 · MLB2" → "PA1 · Colchão … · MLB2". Rótulo que já traz o nome não muda. */
export function nomear(rotulo: string, nomes: Map<string, string>, n: number): string {
 const [sku, ...resto] = rotulo.split(" · ");
 const nome = nomes.get(sku.trim().toUpperCase());
 if (!nome || (resto[0] && !/^(MLB\d|\d+ ped\.|curva|monitorar|acompanhar|refer)/i.test(resto[0]))) return rotulo;
 const fim = resto.length ? " · " + resto.join(" · ") : "";
 return sku + " · " + nome.slice(0, Math.max(0, n - sku.length - 3 - fim.length)) + fim;
}
/** Os códigos que podem ser SKU, para buscar os nomes. */
export const codigosDe = (m: Manifesto) =>
 [...new Set(m.cenas.flatMap((c) => [c.titulo, ...(c.pontos ?? []).map((p) => p.rotulo)]).map((r) => r.split(" · ")[0].trim()))].filter((s) => /^\S{2,40}$/.test(s));

export function clarear(m: Manifesto, nomes: Map<string, string>): Manifesto {
 const contas = m.cenas.find((c) => c.id === "motion-accounts")?.pontos ?? [];
 return { ...m, cenas: m.cenas.map((c): Cena => {
  let pontos = c.pontos?.map((p): Ponto => ({ ...p, rotulo: nomear(p.rotulo, nomes, 150) }));
  let evidencia = c.evidencia;
  if (c.id === "canais" && pontos && contas.length > 1)
   pontos = pontos.flatMap((p) => p.rotulo === "Mercado Livre" ? contas.map((x) => ({ ...x, rotulo: ("Mercado Livre — " + x.rotulo).slice(0, 150) })) : [p]).sort((x, y) => y.valor - x.valor);
  if (c.id === "motion-campaign-effect" && pontos) {
   const bons = pontos.filter((p) => Math.abs(p.valor) <= EFEITO_MAXIMO);
   if (bons.length < pontos.length)
    evidencia = (pontos.length - bons.length) + " campanha(s) fora do gráfico: vendiam pouco demais antes para comparar. As vendas delas estão ao lado.";
   pontos = bons;
  }
  return { ...c, titulo: nomear(c.titulo, nomes, 160), fonte: simples(c.fonte).slice(0, 250), ...(pontos ? { pontos } : {}), ...(evidencia ? { evidencia } : {}) };
 }) };
}

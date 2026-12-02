/**
 * A mesma mídia vista por conta, SKU, campanha ou anúncio.
 *
 * Cada fato é um anúncio DENTRO de uma campanha, no mesmo relatório: somar
 * fatos fecha com o total em qualquer agrupamento. As taxas são sempre da
 * soma (vendas ÷ cliques do grupo), nunca média das taxas das linhas.
 */

export type FatoAds = {
  mlb: string;
  sku: string;
  conta: string;
  campanha: string;
  impressoes: number;
  cliques: number;
  investimento: number;
  receita: number;
  /** Unidades que o canal atribui ao clique: do anúncio clicado + de outro. */
  vendas: number;
  /** Só as do próprio anúncio clicado. */
  vendasDiretas: number;
};

export type ResumoAds = {
  impressoes: number;
  cliques: number;
  investimento: number;
  receita: number;
  vendas: number;
  vendasDiretas: number;
  /** Tudo em %, e nulo quando não há denominador: "não mediu" não é zero. */
  ctr: number | null;
  conversao: number | null;
  conversaoDireta: number | null;
  acos: number | null;
  roas: number | null;
  cpc: number | null;
  custoPorVenda: number | null;
};

const divide = (a: number, b: number) => (b > 0 ? a / b : null);
const pc = (a: number, b: number) => (b > 0 ? (a * 100) / b : null);

export function resumirAds(fatos: FatoAds[]): ResumoAds {
  const s = (k: "impressoes" | "cliques" | "investimento" | "receita" | "vendas" | "vendasDiretas") =>
    fatos.reduce((t, f) => t + f[k], 0);
  const [impressoes, cliques, investimento, receita, vendas, vendasDiretas] = [
    s("impressoes"), s("cliques"), s("investimento"), s("receita"), s("vendas"), s("vendasDiretas"),
  ];
  return {
    impressoes, cliques, investimento, receita, vendas, vendasDiretas,
    ctr: pc(cliques, impressoes),
    conversao: pc(vendas, cliques),
    conversaoDireta: pc(vendasDiretas, cliques),
    acos: pc(investimento, receita),
    roas: receita > 0 ? divide(receita, investimento) : null,
    cpc: divide(investimento, cliques),
    custoPorVenda: divide(investimento, vendas),
  };
}

/** A chave leva a conta: duas contas podem ter campanha com o mesmo nome. */
export const chaveCampanha = (f: { conta: string; campanha: string }) => `${f.conta}|${f.campanha}`;
export const chaveSku = (f: { sku: string; mlb: string }) => f.sku || f.mlb;

export function agruparAds(fatos: FatoAds[], chave: (f: FatoAds) => string): Map<string, FatoAds[]> {
  const mapa = new Map<string, FatoAds[]>();
  for (const f of fatos) {
    const lista = mapa.get(chave(f));
    if (lista) lista.push(f);
    else mapa.set(chave(f), [f]);
  }
  return mapa;
}

/** Quantos itens levam 80% do gasto. */
export function concentracao(gastos: number[]): number {
  const alvo = gastos.reduce((t, g) => t + g, 0) * 0.8;
  if (alvo <= 0) return 0;
  let soma = 0;
  return [...gastos].sort((a, b) => b - a).findIndex((g) => (soma += g) >= alvo) + 1;
}

/** Conversão de visita: unidades ÷ visitas, só de quem tem visita medida. */
export function conversaoDeVisita(
  linhas: { visitas: number | null; unidades: number }[]
): number | null {
  const medidas = linhas.filter((l) => l.visitas != null);
  return pc(medidas.reduce((t, l) => t + l.unidades, 0), medidas.reduce((t, l) => t + (l.visitas ?? 0), 0));
}

export type LeituraAds = { rotulo: string; tom: "up" | "down" | "warn" | "neutral" };

/**
 * Onde o item ganha ou perde da média da conta.
 *
 * Antes de falar de conversão é preciso ter clique: com 1,4% de média, 50
 * cliques sem venda é azar provável, não anúncio ruim. A régua é quantas
 * vendas a média da conta daria naqueles cliques; abaixo de 3 a tela diz
 * que ainda não dá para julgar.
 */
export function lerAds(x: ResumoAds, media: ResumoAds): LeituraAds {
  const esperadas = (x.cliques * (media.conversao ?? 0)) / 100;
  if (!x.cliques || esperadas < 3) return { rotulo: "poucos cliques", tom: "neutral" };
  if (!x.vendas) return { rotulo: "clica e não vende", tom: "down" };
  const contra = (v: number | null, m: number | null) => (v == null || !m ? 1 : v / m);
  const conv = contra(x.conversao, media.conversao);
  const acos = contra(x.acos, media.acos);
  if (conv <= 0.7) return { rotulo: "converte abaixo da conta", tom: acos > 1 ? "down" : "warn" };
  if (contra(x.cpc, media.cpc) >= 1.3 && acos > 1.1) return { rotulo: "clique caro", tom: "warn" };
  if (contra(x.ctr, media.ctr) <= 0.6) return { rotulo: "vende, mas pouco clicado", tom: "warn" };
  if (conv >= 1.2 && acos <= 1) return { rotulo: "converte acima da conta", tom: "up" };
  return { rotulo: "na média", tom: "neutral" };
}

/** A janela do mesmo tamanho que termina na véspera desta. */
export function janelaAnterior(janela: string, janelas: string[]): string | null {
  const [inicio, fim] = janela.split("|");
  const dia = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);
  const dias = Math.round((Date.parse(fim) - Date.parse(inicio)) / 86400000);
  const alvo = `${dia(inicio, -1 - dias)}|${dia(inicio, -1)}`;
  return janelas.includes(alvo) ? alvo : null;
}

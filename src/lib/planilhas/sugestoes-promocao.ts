/**
 * Promoções sugeridas: o que cada anúncio pode fazer, decidido por regra.
 *
 * Regra pura — recebe o anúncio já montado (convites, preço mínimo, custo,
 * giro) e os parâmetros, devolve as opções e qual recomenda. Não fala com
 * banco nem com canal. Roda no servidor E na tela: o lápis troca um
 * parâmetro e a lista se recalcula na hora, sem chamada nenhuma.
 *
 * Spec: .scratch/promocoes-sugeridas/spec.md
 *
 * ── As três perguntas, por anúncio ──
 *
 *  1. Quanto é o mínimo? (tabela de preço mínimo → Fórmula base → custo)
 *  2. Quanto o comprador paga HOJE? O Meli aplica uma promoção por vez,
 *     a de menor preço — o resto está dentro mas encoberto.
 *  3. Qual promoção leva o comprador mais para baixo sem que o que NÓS
 *     recebemos fure o mínimo?
 *
 * ── O que nós recebemos não é o que o comprador paga ──
 *
 * Em co-participada (SMART, PRICE_MATCHING, SMART_LIGHTNING) o Meli põe
 * uma parte do desconto: nós recebemos o cheio menos `seller_percentage`,
 * e o comprador paga ainda menos. Por isso uma co-participada pode ser
 * melhor que baixar o preço sozinho: vende mais barato e recebe mais.
 */
import type { PedidoDeAceite } from "./corpo-promocao";

/* ══ O que entra ═══════════════════════════════════════════════ */

export type PromoDoItem = {
  codigo: string;
  tipo: string;
  nome: string | null;
  /** candidate | pending | started */
  status: string | null;
  /** O que o comprador paga dentro da promoção. 0 ou nulo em convite de preço nosso. */
  preco: number | null;
  precoCheio: number | null;
  minimo: number | null;
  maximo: number | null;
  sugerido: number | null;
  meliPct: number | null;
  sellerPct: number | null;
  oferta: string | null;
  inicio: string | null;
  fim: string | null;
  /** Até quando dá para aceitar (deadline da campanha). */
  prazo: string | null;
  estoqueMin: number | null;
  estoqueMax: number | null;
  /** Desconto extra que o Meli dá por conta dele, em reais. */
  boost: number | null;
};

export type FonteMinimo = "tabela" | "formula_base" | "custo";

export type CustoDoItem = { mercadoria: number; embalagem: number; frete: number; impostoPct: number };

export type ItemBruto = {
  contaId: string;
  contaNome: string;
  mlb: string;
  sku: string | null;
  titulo: string | null;
  foto: string | null;
  tipoAnuncio: "classico" | "premium" | null;
  statusAnuncio: string | null;
  estoque: number | null;
  precoCheio: number | null;
  minimo: { valor: number; fonte: FonteMinimo; vigencia: string | null } | null;
  custo: CustoDoItem | null;
  /** Comissão do anúncio, em pontos (11,5). */
  comissaoPct: number | null;
  /** Margem mínima do produto, em %. Nula = vale a padrão das regras. */
  margemMinimaPct?: number | null;
  /** Nulo quando a empresa não tem pedidos sincronizados — não é zero. */
  vendas: { u7: number; u30: number; u90: number; ultimaVenda: string | null } | null;
  catalogo: { vencedorPreco: number | null; situacao: string | null } | null;
  promos: PromoDoItem[];
};

/**
 * Qual conta manda no mínimo. "duas": a tabela onde há preço, a margem onde
 * não há, e o MAIOR onde há as duas — uma cobre o que falta na outra.
 */
export type BaseMinimo = "preco" | "margem" | "duas";

export type Parametros = {
  baseMinimo: BaseMinimo;
  /** Quanto abaixo do mínimo uma oferta DO CANAL ainda é aceita. 0 = mínimo é piso. */
  toleranciaPct: number;
  /** Diferença menor que isso não vira sugestão — vira "no alvo". */
  diferencaMinimaPct: number;
  diasParado: number;
  /** Tolerância a mais para quem está parado ou com estoque sobrando. */
  toleranciaParadoPct: number;
  /** Estoque que dura mais que isso no ritmo atual conta como sobrando. */
  coberturaAltaDias: number;
  /** Estoque que acaba antes disso: não precisa de desconto. */
  coberturaBaixaDias: number;
  /** Margem de contribuição mínima, em %. Nulo = regra sem número. */
  margemMinimaPct: number | null;
  /** Margem aceita em produto parado ou com estoque sobrando. Nulo = a mesma. */
  margemParadoPct: number | null;
  /** Quanto do estoque oferecer num relâmpago, em %. */
  unidadesRelampagoPct: number;
  /** SKUs que nunca entram sozinhos. */
  listaFora: string[];
  regrasDesligadas: CodigoRegra[];
  /** Onde o preço é nosso: regras que descem até o mínimo menos a tolerância. */
  ateTolerancia: RegraDePreco[];
  /** Todos os mínimos sobem isto, para caber cupom. Zero = regra desligada: empresa que nunca a ligou não tem este campo gravado. */
  aumentoMinimoPct: number;
};

/** As regras em que o preço é nosso, e dá para escolher até onde descer. */
export type RegraDePreco = "meta" | "baixar" | "reescrever";
export const REGRAS_DE_PRECO: RegraDePreco[] = ["meta", "baixar", "reescrever"];

export const PARAMETROS_PADRAO: Parametros = {
  baseMinimo: "preco",
  toleranciaPct: 0,
  diferencaMinimaPct: 2,
  diasParado: 15,
  toleranciaParadoPct: 5,
  coberturaAltaDias: 90,
  coberturaBaixaDias: 15,
  margemMinimaPct: null,
  margemParadoPct: null,
  unidadesRelampagoPct: 30,
  listaFora: [],
  regrasDesligadas: [],
  ateTolerancia: [],
  aumentoMinimoPct: 0,
};

/** O lápis de UM item: o que a pessoa trocou à mão. */
export type Ajuste = { minimo?: number; toleranciaPct?: number; preco?: number };

/* ══ As regras do sistema ═════════════════════════════════════ */

export type CodigoRegra =
  | "meta" | "meli_paga" | "baixar" | "reescrever" | "margem" | "parado" | "estoque_curto"
  | "aumento" | "tolerancia" | "parado_custo" | "relampago" | "pre_acordo" | "lista_fora" | "abaixo_minimo" | "concorrente";

export type Dado = "minimo" | "custo" | "vendas" | "catalogo";

export type RegraDoRobo = {
  codigo: CodigoRegra;
  nome: string;
  /** O que acontece ligada, em uma linha. */
  faz: string;
  /** E desligada. */
  semEla: string;
  /** O dado de que precisa. Sem ele, desliga sozinha. */
  precisa: Dado | null;
  /** De que conta ela depende. "ambas" vale qualquer que seja a base. */
  base: "tabela" | "custo" | "ambas";
  parametros: (keyof Parametros)[];
};

export const REGRAS_DO_ROBO: RegraDoRobo[] = [
  { codigo: "aumento", base: "ambas", nome: "Aumentar todos os mínimos", faz: "Sobe cada mínimo nesta %, para sobrar margem de cupom. O mínimo ajustado à mão não sobe", semEla: "Vale o mínimo da tabela ou da margem, sem acréscimo", precisa: "minimo", parametros: ["aumentoMinimoPct"] },
  { codigo: "tolerancia", base: "tabela", nome: "Tolerância abaixo da tabela", faz: "Onde o preço é do Meli, aceita até esta % abaixo da tabela. Onde é nosso, vale o que cada regra escolher", semEla: "Só aceita o que cobre a tabela", precisa: null, parametros: ["toleranciaPct"] },
  { codigo: "meta", base: "ambas", nome: "Entrar em campanha com o nosso preço", faz: "Convite em que o preço é nosso: entra no preço escolhido aqui. Se o Meli exige menos, entra no teto dele até onde a tolerância deixa", semEla: "Não entra em convite de preço nosso", precisa: "minimo", parametros: [] },
  { codigo: "meli_paga", base: "ambas", nome: "Campanha em que o Meli paga parte", faz: "Marca como vantagem quando o comprador paga menos do que você recebe", semEla: "Não muda a decisão: essa regra é só uma marca", precisa: "minimo", parametros: [] },
  { codigo: "baixar", base: "ambas", nome: "Baixar preço de campanha no ar", faz: "Item que já está na campanha, mais caro que o escolhido aqui: baixa até ele", semEla: "Não mexe em campanha no ar", precisa: "minimo", parametros: ["diferencaMinimaPct"] },
  { codigo: "reescrever", base: "ambas", nome: "Corrigir preço de campanha agendada", faz: "Antes de começar, sobe ou baixa o preço até o escolhido aqui", semEla: "Não mexe em campanha agendada", precisa: "minimo", parametros: ["diferencaMinimaPct"] },
  { codigo: "margem", base: "custo", nome: "Margem mínima padrão", faz: "Produto sem margem própria usa esta. Nunca recebe menos do que fecha a margem", semEla: "Na base de tabela, a margem não trava nada", precisa: "custo", parametros: ["margemMinimaPct"] },
  { codigo: "parado", base: "tabela", nome: "Parado aceita mais desconto", faz: "Sem vender há tantos dias, ou com estoque demais: soma esta % à tolerância. Começa desmarcado", semEla: "Parado segue a tolerância normal", precisa: "vendas", parametros: ["diasParado", "coberturaAltaDias", "toleranciaParadoPct"] },
  { codigo: "parado_custo", base: "custo", nome: "Parado aceita margem menor", faz: "Sem vender há tantos dias, ou com estoque demais: aceita esta margem no lugar da mínima", semEla: "Parado segue a margem mínima", precisa: "vendas", parametros: ["diasParado", "coberturaAltaDias", "margemParadoPct"] },
  { codigo: "estoque_curto", base: "ambas", nome: "Segurar estoque acabando", faz: "Estoque que acaba antes desses dias: a sugestão vem desmarcada e não entra em relâmpago", semEla: "Estoque acabando é tratado como os outros", precisa: "vendas", parametros: ["coberturaBaixaDias"] },
  { codigo: "relampago", base: "ambas", nome: "Limitar unidades no relâmpago", faz: "Oferece só esta % do estoque, dentro do que o Meli aceita", semEla: "Oferece todo o estoque que o Meli aceita", precisa: null, parametros: ["unidadesRelampagoPct"] },
  { codigo: "pre_acordo", base: "ambas", nome: "Deixar pré-acordo de fora", faz: "O que foi negociado com o comercial do Meli não entra por aqui", semEla: "Pré-acordo é avaliado como as outras", precisa: null, parametros: [] },
  { codigo: "lista_fora", base: "ambas", nome: "Lista de fora", faz: "Estes SKUs nunca são sugeridos", semEla: "A lista é ignorada", precisa: null, parametros: ["listaFora"] },
  { codigo: "abaixo_minimo", base: "ambas", nome: "Parar quando já está abaixo do mínimo", faz: "Comprador já paga menos que o mínimo: vira alerta e nada é sugerido", semEla: "Sugere mesmo já estando abaixo do mínimo", precisa: "minimo", parametros: [] },
  { codigo: "concorrente", base: "ambas", nome: "Mostrar concorrente mais barato", faz: "Só um aviso quando o vencedor do catálogo está mais barato", semEla: "Sem o aviso", precisa: "catalogo", parametros: [] },
];

/** Quantos itens têm cada dado — é o que liga ou desliga cada regra na empresa. */
export function cobertura(itens: ItemBruto[], p?: Parametros): Record<Dado, { tem: number; total: number }> {
  const total = itens.length;
  const conta = (f: (i: ItemBruto) => boolean) => ({ tem: itens.filter(f).length, total });
  return {
    minimo: conta((i) => i.minimo != null || (p != null && p.baseMinimo !== "preco" && minimoDaMargem(i, p) != null)),
    custo: conta((i) => i.custo != null),
    vendas: conta((i) => i.vendas != null),
    catalogo: conta((i) => i.catalogo?.vencedorPreco != null),
  };
}

/** A regra está ligada nesta empresa? Desligada à mão ou por falta de dado. */
export function estadoDaRegra(
  r: RegraDoRobo,
  p: Parametros,
  cob: ReturnType<typeof cobertura>
): { ligada: boolean; motivo: string | null } {
  if (p.regrasDesligadas.includes(r.codigo)) return { ligada: false, motivo: "desligada" };
  if (r.precisa && cob[r.precisa].tem === 0) {
    const nome = { minimo: "preço mínimo", custo: "custo", vendas: "vendas", catalogo: "catálogo" }[r.precisa];
    return { ligada: false, motivo: `0 de ${cob[r.precisa].total} com ${nome}` };
  }
  if (r.base === "tabela" && p.baseMinimo === "margem") return { ligada: false, motivo: "a base é custo e margem" };
  if (r.codigo === "parado_custo" && p.baseMinimo === "preco") return { ligada: false, motivo: "a base é a tabela de preço" };
  if (r.codigo === "parado_custo" && p.margemParadoPct == null) return { ligada: false, motivo: "sem margem definida" };
  if (r.codigo === "aumento" && !(p.aumentoMinimoPct > 0)) return { ligada: false, motivo: "sem porcentagem definida" };
  if (r.codigo === "margem" && p.margemMinimaPct == null) return { ligada: false, motivo: "sem margem definida" };
  return { ligada: true, motivo: null };
}

/* ══ O que sai ════════════════════════════════════════════════ */

export type Opcao = {
  id: string;
  acao: "aceitar" | "entrar" | "baixar" | "reescrever";
  regra: CodigoRegra;
  promocao: string;
  tipo: string;
  nome: string;
  comprador: number;
  recebe: number;
  precoAtual: number | null;
  meliPct: number | null;
  prazo: string | null;
  inicio: string | null;
  fim: string | null;
  unidades: number | null;
  margemPct: number | null;
  pedido: PedidoDeAceite;
};

export type Tom = "up" | "down" | "warn" | "info" | "neutral";
export type Tag = { texto: string; tom: Tom };

export type Grupo = "aceitar" | "baixar" | "alerta" | "no_alvo" | "fora";

export type Giro = {
  vendaDia: number | null;
  coberturaDias: number | null;
  diasSemVenda: number | null;
  parado: boolean;
  sobrando: boolean;
  acabando: boolean;
  semControle: boolean;
};

/** O que dá para fazer em UMA promoção do anúncio, e por quê. Opção nula = nada a enviar. */
export type Decisao = { promo: PromoDoItem; opcao: Opcao | null; porque: string };

export type Sugestao = {
  chave: string;
  item: ItemBruto;
  vitrine: number | null;
  valendo: PromoDoItem | null;
  minimo: number | null;
  fonteMinimo: FonteMinimo | "ajustado" | null;
  minimoEfetivo: number | null;
  /** Mínimo com a tolerância comum, antes da extra de giro. */
  pisoSemGiro: number | null;
  toleranciaUsada: number;
  giro: Giro;
  tags: Tag[];
  alertas: string[];
  opcoes: Opcao[];
  recomendada: Opcao | null;
  /** Onde o preço é nosso e vai ao mínimo: convites e campanhas agendadas. */
  noMinimo: Opcao[];
  /** Abaixo da tabela sem como subir o preço. Só entra se a pessoa marcar. */
  foraDaTabela: Opcao[];
  /** O preço é do canal e não fica menor que o de hoje. Só para ver. */
  naoAtrativas: { nome: string; comprador: number; recebe: number; prazo: string | null }[];
  /** Todas as promoções do anúncio, uma a uma. Inclui o que a lista não sugere. */
  decisoes: Decisao[];
  /** Começa marcada na lista? */
  marcada: boolean;
  grupo: Grupo;
  motivo: string;
};

/** Todas as palavras da busca aparecem em algum dos campos, sem acento nem caixa. */
export function casaBusca(busca: string, campos: (string | null)[]): boolean {
  const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const texto = plano(campos.filter(Boolean).join(" "));
  return plano(busca.replace(/MLB-(?=\d)/gi, "MLB")).split(/\s+/).filter(Boolean).every((t) => texto.includes(t));
}

/* ══ O cálculo ════════════════════════════════════════════════ */

const SEM_CONTROLE = 40_000;
const CO_PARTICIPADA = new Set(["SMART", "PRICE_MATCHING", "SMART_LIGHTNING", "MARKETPLACE_CAMPAIGN", "UNHEALTHY_STOCK", "PRE_NEGOTIATED"]);
const NOSSO_PRECO = new Set(["DEAL", "SELLER_CAMPAIGN"]);
const NOSSO_COM_ESTOQUE = new Set(["LIGHTNING", "DOD"]);
const ALTERAVEL = new Set(["DEAL", "SELLER_CAMPAIGN"]);

const r2 = (n: number) => Math.round(n * 100) / 100;
/* Um formatador só: a simulação das regras chama isto milhares de vezes. */
const fmtBrl = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const brl = (n: number) => fmtBrl.format(n);

type ParaMargem = Pick<ItemBruto, "custo" | "comissaoPct" | "tipoAnuncio">;

const comissaoDe = (i: ParaMargem) =>
  i.comissaoPct ?? (i.tipoAnuncio === "premium" ? 16.5 : 11.5);

/** Margem de contribuição sobre o que recebemos. Nulo sem custo. */
export function margemNoPreco(i: ParaMargem, recebe: number): number | null {
  if (!i.custo || !(recebe > 0)) return null;
  const c = i.custo;
  const sobra = recebe * (1 - (comissaoDe(i) + c.impostoPct) / 100) - c.mercadoria - c.embalagem - c.frete;
  return r2((sobra / recebe) * 100);
}

/** O menor preço que fecha a margem pedida. Nulo sem custo. */
export function precoDaMargem(i: ParaMargem, margemPct: number): number | null {
  if (!i.custo) return null;
  const c = i.custo;
  const resto = 1 - (comissaoDe(i) + c.impostoPct + margemPct) / 100;
  if (resto <= 0) return null;
  return r2((c.mercadoria + c.embalagem + c.frete) / resto);
}

/** O mínimo pela margem: a do produto, ou a padrão da empresa. */
export function minimoDaMargem(i: ParaMargem & Pick<ItemBruto, "margemMinimaPct">, p: Parametros, menor: number | null = null): number | null {
  const m = i.margemMinimaPct ?? p.margemMinimaPct;
  return m == null ? null : precoDaMargem(i, menor == null ? m : Math.min(m, menor));
}

/** Os mínimos com o aumento da regra, quando ela está ligada. */
export const comAumento = (p: Parametros, v: number | null): number | null =>
  v == null || p.regrasDesligadas.includes("aumento") || !(p.aumentoMinimoPct > 0) ? v : r2(v * (1 + p.aumentoMinimoPct / 100));

/** O preço que vale, pela base escolhida. */
function pelaBase(b: BaseMinimo, tabela: number | null, margem: number | null): number | null {
  if (b === "preco") return tabela;
  if (b === "margem") return margem;
  return tabela == null ? margem : margem == null ? tabela : Math.max(tabela, margem);
}

/* ══ A tabela que se vê e se edita ════════════════════════════ */

type Tipo = "classico" | "premium";

/** Preço e custo do mesmo SKU. Frete, comissão, margem e Ads são dos últimos 30 dias. */
export type LinhaTabela = {
  sku: string;
  produtoId: string | null;
  titulo: string;
  foto: string | null;
  /** Só os tipos com anúncio ativo. Comissão: a do anúncio e a medida. */
  tipos: Partial<Record<Tipo, { anuncios: number; preco: number | null; comissao: number | null; comissao30: number | null }>>;
  classico: number | null;
  premium: number | null;
  mercadoria: number | null;
  embalagem: number | null;
  impostoPct: number | null;
  freteCadastro: number | null;
  frete30: number | null;
  margemMinimaPct: number | null;
  unidades30: number;
  margem30: number | null;
  adsPct: number | null;
};

export type TabelaPromocao = { linhas: LinhaTabela[]; vigencia: string | null; origem: string | null; inicio: string; fim: string; semSku: number };

/**
 * Frete medido ganha do cadastrado. Faltando um componente, não há custo.
 * Frete cadastrado em zero é campo por preencher: na Bom de Compras, SKU com
 * zero no cadastro paga de R$ 5 a R$ 9 por venda.
 */
export function custoDaLinha(l: LinhaTabela): CustoDoItem | null {
  const frete = l.frete30 ?? (l.freteCadastro || null);
  if (l.mercadoria == null || !(l.mercadoria > 0) || l.embalagem == null || l.impostoPct == null || frete == null) return null;
  return { mercadoria: l.mercadoria, embalagem: l.embalagem, impostoPct: l.impostoPct, frete };
}

/**
 * A maior entre a comissão do anúncio e a medida. A medida sozinha cai em
 * campanha com redução de tarifa, e o piso por ela daria prejuízo assim que
 * a campanha acabasse. Anúncio sem comissão lida usa a padrão do tipo.
 */
export const comissaoUsada = (tipo: Tipo, doAnuncio: number | null | undefined, medida: number | null | undefined) =>
  Math.max(doAnuncio ?? (tipo === "premium" ? 16.5 : 11.5), medida ?? 0);

/** O mínimo de cada tipo, pelas duas contas e pela base escolhida. */
export function minimosDaLinha(l: LinhaTabela, p: Parametros) {
  const de = (tipo: Tipo) => {
    const t = l.tipos[tipo];
    const margem = minimoDaMargem(
      { custo: custoDaLinha(l), tipoAnuncio: tipo, margemMinimaPct: l.margemMinimaPct, comissaoPct: comissaoUsada(tipo, t?.comissao, t?.comissao30) },
      p
    );
    return { tabela: l[tipo], margem, vale: comAumento(p, pelaBase(p.baseMinimo, l[tipo], margem)) };
  };
  return { classico: de("classico"), premium: de("premium") };
}

export type Falta = "preco" | "custo" | "margem" | "tudo";

/** O que falta preencher. Preço: em algum tipo que o SKU anuncia. "tudo": não há conta possível. */
export function faltaNaLinha(l: LinhaTabela, p: Parametros): Falta[] {
  const preco = (Object.keys(l.tipos) as Tipo[]).some((t) => l[t] == null);
  const custo = custoDaLinha(l) == null;
  const margem = l.margemMinimaPct == null && p.margemMinimaPct == null;
  return [preco && "preco", custo && "custo", margem && "margem", preco && custo && "tudo"].filter((x): x is Falta => Boolean(x));
}

/** Põe no anúncio o que está na tabela agora, sem reler os convites no canal. */
export function comTabela(i: ItemBruto, l: LinhaTabela | undefined, vigencia: string | null): ItemBruto {
  if (!l) return i;
  const tipo = i.tipoAnuncio ?? "classico";
  const preco = l[tipo];
  return {
    ...i,
    minimo: preco != null ? { valor: preco, fonte: "tabela", vigencia } : i.minimo?.fonte === "tabela" ? null : i.minimo,
    custo: custoDaLinha(l),
    margemMinimaPct: l.margemMinimaPct,
    comissaoPct: comissaoUsada(tipo, i.comissaoPct, l.tipos[tipo]?.comissao30),
  };
}

/** Quanto o estoque dura e há quanto tempo não vende. */
export function giroDoItem(i: ItemBruto, p: Parametros, hoje: Date): Giro {
  const semControle = i.estoque != null && i.estoque >= SEM_CONTROLE;
  if (!i.vendas) {
    return { vendaDia: null, coberturaDias: null, diasSemVenda: null, parado: false, sobrando: false, acabando: false, semControle };
  }
  const v = i.vendas;
  /* 30 dias quando há venda neles; senão 90, para não chamar de zero
     o produto que vende uma vez por mês. */
  const vendaDia = v.u30 > 0 ? v.u30 / 30 : v.u90 > 0 ? v.u90 / 90 : 0;
  const estoque = semControle ? null : i.estoque;
  const coberturaDias = estoque == null ? null : vendaDia > 0 ? Math.round(estoque / vendaDia) : null;
  const diasSemVenda = v.ultimaVenda
    ? Math.max(0, Math.floor((hoje.getTime() - new Date(v.ultimaVenda).getTime()) / 86_400_000))
    : null;
  const temEstoque = semControle || (estoque ?? 0) > 0;
  const parado = temEstoque && (diasSemVenda == null || diasSemVenda >= p.diasParado);
  const sobrando = coberturaDias != null && coberturaDias >= p.coberturaAltaDias;
  const acabando = coberturaDias != null && coberturaDias < p.coberturaBaixaDias;
  return { vendaDia: r2(vendaDia), coberturaDias, diasSemVenda, parado, sobrando, acabando, semControle };
}

const dataCurta = (iso: string | null) =>
  iso == null ? "" : new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

export function sugerir(i: ItemBruto, pIn: Parametros, ajuste: Ajuste = {}, hoje = new Date()): Sugestao {
  const p = pIn;
  const liga = (c: CodigoRegra) => !p.regrasDesligadas.includes(c);
  const chave = `${i.contaId}:${i.mlb}`;
  const tags: Tag[] = [];
  const alertas: string[] = [];
  const fora: string[] = [];
  const opcoes: Opcao[] = [];
  const reescritas: Opcao[] = [];
  const recusadas: Opcao[] = [];
  const naoAtrativas: Sugestao["naoAtrativas"] = [];
  const decisoes: Decisao[] = [];

  /* ── 2. O que o comprador paga hoje ── */
  const cheio = i.precoCheio ?? i.promos.find((x) => x.precoCheio)?.precoCheio ?? null;
  const noAr = i.promos.filter((x) => x.status === "started" && (x.preco ?? 0) > 0);
  let valendo: PromoDoItem | null = null;
  let vitrine = cheio;
  for (const x of noAr) {
    if (vitrine == null || x.preco! < vitrine - 0.005) { vitrine = x.preco!; valendo = x; }
  }

  /* ── Giro ── */
  const giro = giroDoItem(i, p, hoje);
  const usaGiro = i.vendas != null;

  /* ── 1. O mínimo ── */
  const base = p.baseMinimo;
  const encalhado = usaGiro && (giro.parado || giro.sobrando);
  const daTabela = base === "margem" ? null : comAumento(p, i.minimo?.valor ?? null);
  /* Na base "preço" a margem só entra como trava, com a padrão da empresa. */
  const daMargem = comAumento(p,
    base === "preco"
      ? (liga("margem") && p.margemMinimaPct != null ? precoDaMargem(i, p.margemMinimaPct) : null)
      : minimoDaMargem(i, p));
  const margemEncalhado =
    base !== "preco" && encalhado && liga("parado_custo") && p.margemParadoPct != null ? comAumento(p, minimoDaMargem(i, p, p.margemParadoPct)) : daMargem;
  const minimo = ajuste.minimo ?? (base === "preco" ? daTabela ?? daMargem : pelaBase(base, daTabela, daMargem));
  const fonteMinimo: Sugestao["fonteMinimo"] =
    ajuste.minimo != null ? "ajustado" : minimo == null ? null : minimo === daTabela ? i.minimo!.fonte : "custo";

  /* A tolerância desce da TABELA; a margem é piso. O lápis do item manda nos dois. */
  const tolBase = ajuste.toleranciaPct ?? (base !== "margem" && liga("tolerancia") ? p.toleranciaPct : 0);
  let tol = tolBase;
  if (base !== "margem" && encalhado && liga("parado")) tol += p.toleranciaParadoPct;
  const pisoCom = (t: number, margem: number | null): number | null => {
    if (minimo == null) return null;
    if (ajuste.minimo != null && base !== "preco") return r2(minimo * (1 - t / 100));
    const tab = ajuste.minimo ?? daTabela;
    if (tab == null) return r2((margem ?? minimo) * (1 - (ajuste.toleranciaPct ?? 0) / 100));
    const solto = r2(tab * (1 - t / 100));
    return margem != null && margem > solto ? margem : solto;
  };
  const minimoEfetivo = pisoCom(tol, margemEncalhado);
  /* Até onde cada regra desce por conta própria: a tolerância de giro só serve para aceitar. */
  const pisoComum = pisoCom(tolBase, daMargem);
  const alvoDe = (r: RegraDePreco) => (p.ateTolerancia.includes(r) ? pisoComum! : minimo!);
  /* O menor valor que não é "abaixo da tabela" para aquela opção. */
  const pisoDaOpcao = (o: Opcao) => (o.acao !== "aceitar" && p.ateTolerancia.includes(o.regra as RegraDePreco) ? pisoComum! : minimo!);
  const furou = (o: Opcao) => minimo != null && o.recebe < pisoDaOpcao(o) - 0.005;

  /* ── Tags de situação ── */
  if (valendo) tags.push({ texto: `Vale: ${valendo.nome ?? valendo.tipo} ${brl(valendo.preco!)}`, tom: "up" });
  const encobertas = noAr.filter((x) => x !== valendo).length;
  if (encobertas) tags.push({ texto: `${encobertas} encoberta${encobertas > 1 ? "s" : ""}`, tom: "neutral" });
  for (const x of i.promos.filter((x) => x.status === "pending")) {
    tags.push({ texto: `Agendada ${dataCurta(x.inicio)}${x.preco ? ` · ${brl(x.preco)}` : ""}`, tom: "info" });
  }
  const convites = i.promos.filter((x) => x.status === "candidate").length;
  if (convites) tags.push({ texto: `${convites} convite${convites > 1 ? "s" : ""}`, tom: "neutral" });
  if (usaGiro) {
    if (giro.diasSemVenda == null) tags.push({ texto: "Sem venda em 90 dias", tom: "warn" });
    else if (giro.parado) tags.push({ texto: `Parado há ${giro.diasSemVenda} dias`, tom: "warn" });
    if (giro.semControle) tags.push({ texto: "Sem controle de estoque", tom: "neutral" });
    else if (giro.coberturaDias != null) {
      tags.push({
        texto: giro.coberturaDias > 365 ? "Estoque p/ mais de 1 ano" : `Estoque p/ ${giro.coberturaDias} dias`,
        tom: giro.acabando ? "down" : giro.sobrando ? "warn" : "neutral",
      });
    }
  }
  if (!i.minimo) tags.push({ texto: "Sem preço na tabela", tom: "warn" });
  else if (i.minimo.fonte === "formula_base") tags.push({ texto: "Preço da Fórmula base", tom: "neutral" });
  if (!i.custo) tags.push({ texto: "Sem custo", tom: "warn" });
  if (base === "duas" && daTabela != null && daMargem != null && daMargem > daTabela + 0.005) {
    tags.push({ texto: `Tabela ${brl(daTabela)} abaixo da margem ${brl(daMargem)}`, tom: "warn" });
  }

  const resultado = (grupo: Grupo, motivo: string, ops: Opcao[] = [], recomendada: Opcao | null = null, marcada = false): Sugestao => ({
    chave, item: i, vitrine, valendo, minimo, minimoEfetivo, toleranciaUsada: tol,
    pisoSemGiro: pisoComum, giro, fonteMinimo,
    tags, alertas, opcoes: ops, recomendada, marcada, grupo, motivo, naoAtrativas,
    /* Saída antes da análise (pausado, sem estoque, sem mínimo): o motivo vale para todas. */
    decisoes: decisoes.length ? decisoes : i.promos.map((promo) => ({ promo, opcao: null, porque: alertas[0] ?? motivo })),
    noMinimo: [...ops.filter((o) => o.acao === "entrar" && minimo != null && !furou(o)), ...reescritas],
    foraDaTabela: [...ops.filter(furou), ...recusadas],
  });

  /* ── Quem não entra de jeito nenhum ── */
  if (i.statusAnuncio && i.statusAnuncio !== "active" && i.statusAnuncio !== "ativo") {
    return resultado("fora", `anúncio ${i.statusAnuncio === "paused" || i.statusAnuncio === "pausado" ? "pausado" : i.statusAnuncio}`);
  }
  if (!giro.semControle && i.estoque != null && i.estoque <= 0) return resultado("fora", "sem estoque");
  if (liga("lista_fora") && i.sku && p.listaFora.some((s) => s.trim().toUpperCase() === i.sku!.trim().toUpperCase())) {
    return resultado("fora", "na lista de fora");
  }
  if (minimo == null || minimoEfetivo == null) {
    alertas.push(
      base === "preco" ? "sem preço na tabela"
        : !i.custo ? (base === "duas" ? "sem preço na tabela e sem custo completo" : "sem custo completo")
        : (i.margemMinimaPct ?? p.margemMinimaPct) == null ? "sem margem mínima"
        : "custos e margem passam de 100% do preço"
    );
    return resultado("alerta", "sem preço mínimo");
  }

  /* ── R13: já abaixo do mínimo ── */
  const pisoSemGiro = pisoComum!;
  /* Centavos abaixo não é alerta: a mesma diferença mínima que separa "no alvo". */
  const jaAbaixo = liga("abaixo_minimo") && vitrine != null && vitrine < pisoSemGiro * (1 - p.diferencaMinimaPct / 100) - 0.01;
  if (jaAbaixo) alertas.push(`o comprador paga ${brl(vitrine!)} e o mínimo é ${brl(minimo)}${comAumento(p, 1) !== 1 ? ` (+${p.aumentoMinimoPct}%)` : ""}`);

  /* ── 3. As opções ── */
  const dif = p.diferencaMinimaPct / 100;
  const melhora = (comprador: number) => vitrine == null || comprador < vitrine * (1 - dif) - 0.005;
  const unidadesDe = (x: PromoDoItem): number | null | "nao" => {
    if (x.estoqueMin == null && x.estoqueMax == null) return null;
    if (usaGiro && liga("estoque_curto") && giro.acabando) return "nao";
    const estoque = giro.semControle ? x.estoqueMax ?? 1 : i.estoque ?? 0;
    const min = x.estoqueMin ?? 1;
    const max = Math.min(x.estoqueMax ?? estoque, estoque);
    if (max < min) return "nao";
    const pct = liga("relampago") ? p.unidadesRelampagoPct : 100;
    return Math.max(min, Math.min(max, Math.floor((estoque * pct) / 100)));
  };
  const nova = (o: Omit<Opcao, "id" | "margemPct">): Opcao => ({
    ...o,
    id: `${o.promocao}:${o.pedido.oferta ?? o.acao}`,
    margemPct: margemNoPreco(i, o.recebe),
  });

  for (const x of i.promos) {
    const tipo = x.tipo.toUpperCase();
    const nome = x.nome ?? tipo;
    const decide = (porque: string, opcao: Opcao | null = null) => { decisoes.push({ promo: x, opcao, porque }); return opcao; };

    /* Co-participada: o canal define o preço, e o Meli põe uma parte. */
    if (x.status === "candidate" && CO_PARTICIPADA.has(tipo)) {
      if (tipo === "PRE_NEGOTIATED" && liga("pre_acordo")) { fora.push(`${nome}: pré-acordo`); decide("pré-acordo protegido: aceite pela campanha"); continue; }
      const comprador = x.preco;
      if (comprador == null || !(comprador > 0)) { decide("o canal ainda não mandou o preço"); continue; }
      const base = x.precoCheio ?? cheio;
      const recebe = x.sellerPct != null && base ? r2(base * (1 - x.sellerPct / 100)) : comprador;
      const abaixo = recebe < minimoEfetivo - 0.005;
      const naoBaixa = !abaixo && !melhora(comprador);
      if (abaixo) fora.push(`${nome}: você receberia ${brl(recebe)}`);
      else if (naoBaixa) naoAtrativas.push({ nome, comprador, recebe, prazo: x.prazo });
      const u = unidadesDe(x);
      if (u === "nao") { if (!naoBaixa) fora.push(`${nome}: estoque não cobre o relâmpago`); decide("estoque não cobre o relâmpago"); continue; }
      const op = nova({
        acao: "aceitar", regra: recebe > comprador + 0.005 ? "meli_paga" : "meta",
        promocao: x.codigo, tipo, nome, comprador, recebe, precoAtual: null, meliPct: x.meliPct,
        prazo: x.prazo, inicio: x.inicio, fim: x.fim, unidades: u,
        pedido: { mlb: i.mlb, promocao: x.codigo, tipo, oferta: x.oferta, estoque: u, tetoDoCanal: comprador },
      });
      decide(abaixo ? `você receberia ${brl(recebe)}, mínimo ${brl(minimo)}` : naoBaixa ? "não baixa o preço de hoje" : "", op);
      if (!naoBaixa) (abaixo ? recusadas : opcoes).push(op);
      continue;
    }

    /* Convite em que o preço é nosso: entra no mínimo, dentro da faixa do canal. */
    if (x.status === "candidate" && (NOSSO_PRECO.has(tipo) || NOSSO_COM_ESTOQUE.has(tipo))) {
      if (!liga("meta")) { decide("regra Entrar no mínimo desligada"); continue; }
      const teto = NOSSO_COM_ESTOQUE.has(tipo) ? x.sugerido ?? x.maximo : x.maximo;
      let preco = ajuste.preco ?? alvoDe("meta");
      let abaixo = false;
      if (teto != null && preco > teto + 0.005) {
        if (teto >= minimoEfetivo - 0.005) preco = teto;
        else { fora.push(`${nome}: o canal aceita até ${brl(teto)}`); preco = teto; abaixo = true; }
      }
      if (x.minimo != null && preco < x.minimo) preco = x.minimo;
      preco = r2(preco);
      const naoBaixa = !abaixo && !melhora(preco);
      /* Sem desconto de 5% sobre o cheio o Meli recusa. */
      if (naoBaixa && cheio != null && preco > cheio * 0.95 + 0.005) { decide(`${brl(preco)} não dá 5% de desconto`); continue; }
      const u = NOSSO_COM_ESTOQUE.has(tipo) ? unidadesDe(x) : null;
      if (u === "nao") { if (!naoBaixa) fora.push(`${nome}: estoque não cobre o relâmpago`); decide("estoque não cobre o relâmpago"); continue; }
      const op = nova({
        acao: "entrar", regra: "meta", promocao: x.codigo, tipo, nome, comprador: preco, recebe: preco,
        precoAtual: null, meliPct: null, prazo: x.prazo, inicio: x.inicio, fim: x.fim, unidades: u,
        pedido: { mlb: i.mlb, promocao: x.codigo, tipo, preco, oferta: x.oferta, estoque: u, tetoDoCanal: teto },
      });
      decide(abaixo ? `o canal aceita até ${brl(teto!)}, mínimo ${brl(minimo)}` : naoBaixa ? "não baixa o preço de hoje" : "", op);
      if (!naoBaixa) (abaixo ? recusadas : opcoes).push(op);
      continue;
    }

    /* Agendada: antes de começar o preço ainda sobe e desce. */
    if (x.status === "pending" && ALTERAVEL.has(tipo) && (x.preco ?? 0) > 0) {
      if (!liga("reescrever")) { decide("regra Reescrever desligada"); continue; }
      /* O Meli exige 5% de desconto: acima disso ele recusa a subida. */
      const limite = x.maximo ?? (cheio == null ? null : cheio * 0.95);
      const alvo = Math.floor(Math.min(ajuste.preco ?? alvoDe("reescrever"), limite ?? Infinity) * 100 + 1e-6) / 100;
      if (alvo < minimoEfetivo - 0.005) { decide(`só vai até ${brl(alvo)}, mínimo ${brl(minimo)}`); continue; }
      if (Math.abs(alvo / x.preco! - 1) < dif) { decide("agendada no preço certo"); continue; }
      reescritas.push(decide(alvo > x.preco! ? "agendada abaixo do preço escolhido" : "agendada acima do preço escolhido", nova({
        acao: "reescrever", regra: "reescrever", promocao: x.codigo, tipo, nome, comprador: alvo, recebe: alvo,
        precoAtual: x.preco, meliPct: null, prazo: null, inicio: x.inicio, fim: x.fim, unidades: null,
        pedido: { mlb: i.mlb, promocao: x.codigo, tipo, preco: alvo, alterar: true, agendada: true, precoAtual: x.preco },
      }))!);
      continue;
    }

    /* Já dentro de campanha própria, acima do mínimo: baixa (só desce). */
    if (x.status === "started" && ALTERAVEL.has(tipo) && (x.preco ?? 0) > 0) {
      if (!liga("baixar")) { decide("regra Baixar preço desligada"); continue; }
      const alvo = r2(ajuste.preco ?? alvoDe("baixar"));
      if (alvo >= x.preco! * (1 - dif) - 0.005) { decide(x.preco! < minimo - 0.005 ? "já abaixo do mínimo: campanha começada só desce" : "já no preço certo"); continue; }
      if (alvo < minimoEfetivo - 0.005) { decide(`o preço pedido fura o mínimo ${brl(minimo)}`); continue; }
      if (!melhora(alvo)) { decide("outra promoção já está mais barata"); continue; }
      opcoes.push(decide("", nova({
        acao: "baixar", regra: "baixar", promocao: x.codigo, tipo, nome, comprador: alvo, recebe: alvo,
        precoAtual: x.preco, meliPct: null, prazo: null, inicio: x.inicio, fim: x.fim, unidades: null,
        pedido: { mlb: i.mlb, promocao: x.codigo, tipo, preco: alvo, alterar: true, precoAtual: x.preco },
      }))!);
      continue;
    }

    decide(
      x.status === "started" ? (x === valendo ? "valendo agora" : "dentro, encoberta por preço menor")
        : x.status === "pending" ? "já aceita: o preço é do canal"
        : "o sistema não envia este tipo"
    );
  }

  if (jaAbaixo) {
    for (const d of decisoes) d.porque ||= "o preço de hoje já está abaixo do mínimo";
    return resultado("alerta", "já abaixo do mínimo");
  }

  /* Na tabela primeiro; depois o menor preço ao comprador; empate, quem recebe mais. */
  opcoes.sort((a, b) => Number(furou(a)) - Number(furou(b)) || a.comprador - b.comprador || b.recebe - a.recebe);
  const recomendada = opcoes[0] ?? null;
  for (const d of decisoes) {
    if (d.porque || !d.opcao) continue;
    d.porque = d.opcao === recomendada
      ? (furou(d.opcao) ? "abaixo da tabela, dentro da tolerância" : "menor preço sem furar o mínimo")
      : `${recomendada.nome} leva a ${brl(recomendada.comprador)}`;
  }

  if (recomendada?.regra === "meli_paga") {
    tags.push({ texto: `Meli paga ${brl(recomendada.recebe - recomendada.comprador)} do desconto`, tom: "up" });
  }
  const boost = i.promos.find((x) => x.status === "candidate" && x.boost);
  if (boost?.boost) tags.push({ texto: `Boost do Meli ${brl(boost.boost)}`, tom: "up" });
  const venc = i.catalogo?.vencedorPreco;
  if (liga("concorrente") && venc != null && recomendada && venc < recomendada.comprador - 0.005) {
    tags.push({ texto: `Catálogo: vencedor a ${brl(venc)}`, tom: "warn" });
  }

  if (!recomendada) {
    const noAlvo = vitrine != null && vitrine <= minimo * (1 + dif) + 0.005;
    return resultado(noAlvo ? "no_alvo" : "fora", noAlvo ? "no alvo" : fora[0] ?? "nenhuma promoção leva ao mínimo");
  }

  /*
   * Começa desmarcada — entra só se a pessoa marcar:
   *  · estoque acabando: o desconto é dinheiro dado à toa;
   *  · abaixo do mínimo da tabela: só a tolerância de giro deixou passar,
   *    e "selecionar tudo" não pode levar isso junto sem ninguém ver.
   */
  const acabando = usaGiro && liga("estoque_curto") && giro.acabando;
  const abaixoDaTabela = furou(recomendada);
  if (acabando) tags.push({ texto: "Talvez desnecessário", tom: "warn" });
  if (!abaixoDaTabela && recomendada.recebe < minimo - 0.005) tags.push({ texto: `Mínimo ${brl(minimo)} menos a tolerância`, tom: "info" });
  if (abaixoDaTabela) tags.push({ texto: `Abaixo da tabela (${brl(minimo)}) · tolerância${recomendada.recebe < pisoSemGiro - 0.005 ? " de giro" : ""}`, tom: "down" });
  const marcada = !acabando && !abaixoDaTabela;

  const motivo =
    recomendada.acao === "baixar"
      ? `baixar ${brl(recomendada.precoAtual!)} → ${brl(recomendada.comprador)}`
      : recomendada.regra === "meli_paga"
        ? `comprador ${brl(recomendada.comprador)}, você recebe ${brl(recomendada.recebe)}`
        : `entrar a ${brl(recomendada.comprador)}`;
  return resultado(recomendada.acao === "baixar" ? "baixar" : "aceitar", motivo, opcoes, recomendada, marcada);
}

/** O que muda na lista se a regra for virada (ligada ↔ desligada). */
export type EfeitoRegra = { entram: number; saem: number; precos: number; marcas: number; exemplos: { titulo: string; antes: string; depois: string }[] };

export function virarRegra(p: Parametros, c: CodigoRegra): Parametros {
  const desligada = p.regrasDesligadas.includes(c);
  /* "aumento" também está desligada com 0%: ligar põe 5% para começar. */
  if (c === "aumento" && !(p.aumentoMinimoPct > 0)) return { ...p, aumentoMinimoPct: 5, regrasDesligadas: p.regrasDesligadas.filter((x) => x !== c) };
  return { ...p, regrasDesligadas: desligada ? p.regrasDesligadas.filter((x) => x !== c) : [...p.regrasDesligadas, c] };
}

/** Troca até onde a regra desce: mínimo ↔ mínimo menos a tolerância. */
export const virarAlvo = (p: Parametros, c: RegraDePreco): Parametros => ({
  ...p,
  ateTolerancia: p.ateTolerancia.includes(c) ? p.ateTolerancia.filter((x) => x !== c) : [...p.ateTolerancia, c],
});

export function efeitoDaRegra(itens: ItemBruto[], q: Parametros, antes: Sugestao[], hoje = new Date()): EfeitoRegra {
  const e: EfeitoRegra = { entram: 0, saem: 0, precos: 0, marcas: 0, exemplos: [] };
  /* O que seria enviado: a recomendada, mais a agendada a corrigir. */
  const plano = (s: Sugestao) => [s.recomendada, ...s.noMinimo.filter((o) => o.acao === "reescrever")].filter((o): o is Opcao => o != null);
  const texto = (s: Sugestao) => plano(s).map((o) => `${o.nome} ${brl(o.comprador)}${o.unidades ? ` (${o.unidades} un.)` : ""}`).join(" + ") || "sem sugestão";
  itens.forEach((i, k) => {
    const a = antes[k];
    const d = sugerir(i, q, {}, hoje);
    const [ta, td] = [texto(a), texto(d)];
    const [na, nd] = [plano(a).length, plano(d).length];
    if (nd > na) e.entram++;
    else if (nd < na) e.saem++;
    else if (ta !== td) e.precos++;
    else if (a.marcada !== d.marcada) e.marcas++;
    else return;
    if (e.exemplos.length < 3) {
      e.exemplos.push({
        titulo: i.titulo ?? i.mlb,
        antes: ta === td ? (a.marcada ? "marcada" : "desmarcada") : ta,
        depois: ta === td ? (d.marcada ? "marcada" : "desmarcada") : td,
      });
    }
  });
  return e;
}

/** A lista inteira, na ordem da tela: prazo, depois o que o Meli paga, depois o maior desconto. */
export function sugerirTodos(
  itens: ItemBruto[],
  p: Parametros,
  ajustes: Map<string, Ajuste> = new Map(),
  hoje = new Date()
): Sugestao[] {
  const peso: Record<Grupo, number> = { aceitar: 0, baixar: 1, alerta: 2, no_alvo: 3, fora: 4 };
  return itens
    .map((i) => sugerir(i, p, ajustes.get(`${i.contaId}:${i.mlb}`), hoje))
    .sort((a, b) => {
      if (peso[a.grupo] !== peso[b.grupo]) return peso[a.grupo] - peso[b.grupo];
      const pa = a.recomendada?.prazo ?? "9999";
      const pb = b.recomendada?.prazo ?? "9999";
      if (pa !== pb) return pa.localeCompare(pb);
      const ma = a.recomendada?.regra === "meli_paga" ? 0 : 1;
      const mb = b.recomendada?.regra === "meli_paga" ? 0 : 1;
      if (ma !== mb) return ma - mb;
      const da = a.vitrine && a.recomendada ? 1 - a.recomendada.comprador / a.vitrine : 0;
      const db = b.vitrine && b.recomendada ? 1 - b.recomendada.comprador / b.vitrine : 0;
      return db - da;
    });
}

/* ══ Simulação: em que preço o anúncio vende mais ═════════════ */

export type DiaDoAnuncio = { data: string; preco: number | null; unidades: number; visitas: number | null; estoque: number | null };

export type FaixaDePreco = { de: number; ate: number; dias: number; unidades: number; porDia: number; conversao: number | null };

/**
 * Unidades POR DIA NO AR em cada faixa de preço, nos dias que a leitura
 * diária registrou.
 *
 * Por dia, e não no total: o preço que ficou 60 dias no ar soma mais
 * venda que o que ficou 5, e isso não diz que vende melhor. Dia sem preço
 * lido ou sem estoque fica de fora — não mediu, não é zero.
 *
 * As faixas são de 3% (preço praticado oscila centavos de um dia para o
 * outro e cada centavo viraria uma faixa de um dia só).
 */
export function desempenhoPorPreco(dias: DiaDoAnuncio[]): { faixas: FaixaDePreco[]; melhor: FaixaDePreco | null } {
  const validos = dias.filter((d) => d.preco != null && d.preco > 0 && (d.estoque == null || d.estoque > 0));
  if (!validos.length) return { faixas: [], melhor: null };
  const ordenados = [...validos].sort((a, b) => a.preco! - b.preco!);
  const faixas: (FaixaDePreco & { visitas: number; comVisita: number })[] = [];
  for (const d of ordenados) {
    let f = faixas[faixas.length - 1];
    if (!f || d.preco! > f.de * 1.03) {
      f = { de: d.preco!, ate: d.preco!, dias: 0, unidades: 0, porDia: 0, conversao: null, visitas: 0, comVisita: 0 };
      faixas.push(f);
    }
    f.ate = d.preco!;
    f.dias++;
    f.unidades += d.unidades;
    if (d.visitas != null) { f.visitas += d.visitas; f.comVisita += d.unidades; }
  }
  const saida = faixas.map(({ visitas, comVisita, ...f }) => ({
    ...f,
    porDia: r2(f.unidades / f.dias),
    conversao: visitas > 0 ? r2((comVisita / visitas) * 100) : null,
  }));
  /* Faixa de 1 ou 2 dias é sorte, não padrão: só disputa quem ficou 3+ dias. */
  const candidatas = saida.filter((f) => f.dias >= 3);
  const melhor = (candidatas.length ? candidatas : saida).reduce((a, b) => (b.porDia > a.porDia ? b : a));
  return { faixas: saida, melhor };
}

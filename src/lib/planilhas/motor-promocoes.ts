/* eslint-disable */
import { faixaDaComissao } from "./faixa-comissao";

// Util functions for math
export function roundup(x: number, d: number = 0): number {
  const m = Math.pow(10, d);
  const v = x * m;
  if (v > 0) {
    return Math.ceil(v - 1e-9) / m;
  } else {
    return -Math.ceil(-v - 1e-9) / m;
  }
}

export function norm(s: any): string {
  if (s == null) return "";
  return String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

// Interfaces
export interface BaseMLBEntry {
  tipo: string;
  padrao: number;
}

export interface FormulaBaseData {
  baseMlb: Map<string, BaseMLBEntry>;
  precosSKU: Map<string, Record<number, number>>;
  precosMLB: Map<string, Record<number, number>>;
  /** Custos por SKU (chave em maiúsculas), para a regra de margem. */
  custos?: Map<string, CustoSku>;
  /** De onde sai o preço mínimo. Ausente = só a tabela, como sempre foi. */
  regra?: RegraPreco;
}

/** O que compõe o custo de uma unidade, fora a comissão (que é a variável). */
export interface CustoSku {
  margemMinimaPct?: number | null;
  mercadoria: number;
  embalagem: number;
  frete: number;
  /** Em pontos percentuais. */
  impostoPct: number;
}

/**
 * De onde sai o preço mínimo de uma promoção.
 *
 *   tabela — a Fórmula base, como sempre foi.
 *   margem — calculado dos custos: o preço que ainda deixa `margemMinima`%.
 *   maior  — o maior dos dois. Só participa o que passa nas duas réguas:
 *            é o modo em que nenhuma promoção aceita dá prejuízo.
 */
export interface RegraPreco {
  modo: "tabela" | "margem" | "maior";
  /** Em pontos percentuais, ex.: 8 para 8%. */
  margemMinima: number;
  /**
   * O número da tabela é ALVO ou PISO?
   *
   *   alvo (padrão) — é o preço que se quer cobrar. O motor o PROPÕE na
   *     campanha e aceita a contraproposta do canal até 5% abaixo dele. É
   *     a Fórmula base do Mercado Livre, onde cada linha é o preço
   *     pretendido naquela faixa de comissão.
   *
   *   piso — é o mínimo que se pode aceitar. O motor não propõe preço
   *     nenhum: compara o que o canal propôs com o piso e decide
   *     participar ou não, deixando o preço da campanha como está.
   *
   * A distinção não é cosmética. Tratar piso como alvo faz o motor
   * PROPOR o mínimo: num skate publicado a R$ 399, com o canal propondo
   * R$ 379,05 e piso de R$ 251,13, ele devolvia "participar em R$ 251,13"
   * — R$ 148 de desconto que ninguém pediu. É o caso de quem tem custo em
   * vez de tabela de preço, que é como quase todo cliente começa.
   */
  comoUsar?: "alvo" | "piso";
  /**
   * Na régua de margem: a tolerância pode descer abaixo da margem mínima?
   * É a chave "A tolerância pode furar a margem" do painel, separada da
   * chave da tabela desde 04/12/2026 — antes as duas eram `comoUsar` e
   * ligar uma ligava a outra. Ausente = segue `comoUsar`, como era.
   */
  furaMargem?: boolean;
  /**
   * Quanto a oferta do canal pode ficar abaixo da referência e ainda ser
   * aceita, em pontos percentuais. Cadastro da empresa (db/36).
   *
   * Não é o desconto mínimo do canal: aquele é regra do Mercado Livre e
   * fica em ConfigCanal. Este é decisão comercial — 5 reproduz o
   * comportamento antigo, 0 é o certo quando a referência é piso de
   * custo. Ausente cai no padrão de cada leitura: 5% em "alvo", 0 em
   * "piso".
   */
  toleranciaPct?: number;
  /** As regras do painel. Ausente = como o motor sempre decidiu. */
  chaves?: Partial<ChavesPlanilha>;
}

export type CasoPlanilha = "reducao" | "semReducao" | "nossa";

/**
 * A que preço se oferta.
 *
 *   canal      — fica no preço que veio (a maior margem que a campanha permite).
 *   minimo     — desce até o nosso mínimo.
 *   tolerancia — desce até o mínimo menos a tolerância, para ganhar das outras
 *                promoções do mesmo anúncio. O Meli mostra a de menor preço.
 *
 * Só desce: subir o canal recusa (ver o teto em `processar.ts`).
 */
export type PrecoDaOferta = "canal" | "minimo" | "tolerancia";

/** O que a pessoa escolhe no painel da planilha, por tipo de campanha. */
export interface ChavesPlanilha {
  /** Entrar em campanha com redução de tarifa. */
  reducao: boolean;
  /** Aceitar proposta até a tolerância abaixo do mínimo. */
  reducaoTolerancia: boolean;
  /** Só tem efeito na linha em que o canal deixa mudar o preço. */
  reducaoPreco: PrecoDaOferta;
  semReducao: boolean;
  semReducaoTolerancia: boolean;
  semReducaoPreco: PrecoDaOferta;
  nossa: boolean;
  /** Na nossa: quando o mínimo não dá os 5% de desconto, usar a tolerância. */
  nossaTolerancia: boolean;
  /** Na nossa, "canal" é a porcentagem que já está na planilha. */
  nossaPreco: PrecoDaOferta;
  /** Subir todos os mínimos em `aumentoPct`%, para caber cupom. */
  aumento: boolean;
  aumentoPct: number;
}

/** Reproduz o motor de antes das chaves. */
export const CHAVES_PADRAO: ChavesPlanilha = {
  reducao: true,
  reducaoTolerancia: true,
  reducaoPreco: "canal",
  semReducao: true,
  semReducaoTolerancia: true,
  semReducaoPreco: "canal",
  nossa: true,
  nossaTolerancia: false,
  nossaPreco: "minimo",
  aumento: false,
  aumentoPct: 5,
};

export const PRECOS_DA_OFERTA: PrecoDaOferta[] = ["canal", "minimo", "tolerancia"];

/** Só valores conhecidos; o resto fica no padrão. Serve a formulário e a banco. */
export function lerChaves(v: unknown): ChavesPlanilha {
  const r: Record<string, boolean | string | number> = { ...CHAVES_PADRAO };
  if (v && typeof v === "object") {
    for (const k of Object.keys(r)) {
      const x = (v as Record<string, unknown>)[k];
      if (typeof x !== typeof r[k]) continue;
      if (typeof x === "boolean") r[k] = x;
      else if (typeof x === "number") { if (Number.isFinite(x)) r[k] = Math.min(50, Math.max(0, x)); }
      else if (PRECOS_DA_OFERTA.includes(x as PrecoDaOferta)) r[k] = x as string;
    }
  }
  return r as unknown as ChavesPlanilha;
}

const chavesDe = (data: FormulaBaseData): ChavesPlanilha => ({ ...CHAVES_PADRAO, ...data.regra?.chaves });

/** Quanto os mínimos sobem, em fração. Zero com a regra desligada. */
export function aumentoDoMinimo(data: FormulaBaseData): number {
  const c = chavesDe(data);
  return c.aumento ? c.aumentoPct / 100 : 0;
}

/** A base com tolerância zero, quando a chave dela está desligada. */
const semTolerancia = (data: FormulaBaseData): FormulaBaseData => ({
  ...data,
  regra: { modo: "tabela", margemMinima: 0, ...data.regra, toleranciaPct: 0 },
});

/**
 * Se a tolerância entra naquele tipo de campanha. Quem desce o preço até ela
 * também a aceita: recusar proposta mais alta que a nossa não faria sentido.
 */
const usaTolerancia = (data: FormulaBaseData, caso: CasoPlanilha): boolean => {
  const c = chavesDe(data);
  return c[`${caso}Tolerancia`] || c[`${caso}Preco`] === "tolerancia";
};

/** A tolerância que vale naquele tipo de campanha, em fração. */
export function toleranciaDoCaso(data: FormulaBaseData, caso: CasoPlanilha): number {
  return usaTolerancia(data, caso) ? toleranciaEfetiva(data) : 0;
}

/** O preço que se escreve quando a proposta está acima dele. Nulo = fica o do canal. */
function precoMenor(data: FormulaBaseData, caso: CasoPlanilha, tabela: number, folga: number, proposta: number): number | null {
  const preco = chavesDe(data)[`${caso}Preco`];
  if (preco === "canal") return null;
  const alvo = r2(preco === "minimo" ? tabela : tabela * (1 - folga));
  return alvo < proposta - 0.01 ? alvo : null;
}

/**
 * O que muda de canal para canal.
 *
 * A matriz de preço por faixa de comissão NÃO muda: mercadoria, embalagem
 * e imposto são os mesmos vendendo no Meli ou na Shopee. O que muda é em
 * que faixa o canal cai e o que ele aceita como oferta — e é só isso que
 * este objeto carrega.
 *
 * Os valores padrão são os do Mercado Livre, que era o que estava escrito
 * no código antes desta configuração existir. Quem chamar sem config
 * continua tendo o comportamento de sempre.
 */
export interface ConfigCanal {
  /** Desconto mínimo que o canal aceita. Meli: 0,05. */
  descontoMinimo: number;
  /** Menor faixa de comissão negociável. Meli: 0,045. */
  comissaoMinima: number;
  /** O canal cobra diferente por tipo de anúncio? Meli: sim. */
  usaTipoAnuncio: boolean;
  /**
   * Alíquota cheia do canal, por tipo.
   *
   * A chave `geral` é a alíquota única, usada por quem não separa tipo.
   * No Meli, `classico` e `premium` — cinco pontos que mudam o preço que
   * fecha a margem.
   */
  comissaoPorTipo: Record<string, number>;
}

export const CONFIG_PADRAO: ConfigCanal = {
  descontoMinimo: 0.05,
  comissaoMinima: 0.045,
  usaTipoAnuncio: true,
  comissaoPorTipo: { classico: 0.115, premium: 0.165, geral: 0.115 },
};

/**
 * Piso da tabela: o menor preço que ainda preserva a margem.
 *
 * O canal recusa desconto abaixo do mínimo dele, então a tabela sozinha
 * nunca é ofertável — o piso é o ponto de partida real de qualquer
 * promoção. Num canal que aceita desconto zero, o piso é a própria
 * tabela.
 */
export const PISO = 0.95;

/** Preço de tabela no piso do canal. */
export function precoPiso(tabela: number, descontoMinimo = 1 - PISO): number {
  return Math.round(tabela * (1 - descontoMinimo) * 100) / 100;
}

/**
 * Preço com desconto extra, aplicado SOBRE O PISO.
 *
 * O desconto extra não parte da tabela cheia: parte do menor preço que a
 * margem aguenta. Aplicar sobre a tabela deixaria o resultado 5% acima do
 * pretendido — num item de mil reais, R$ 45 a mais em cada anúncio de uma
 * campanha inteira.
 */
export function precoComExtra(
  tabela: number,
  extra: number,
  descontoMinimo = 1 - PISO
): number {
  return Math.round(precoPiso(tabela, descontoMinimo) * (1 - extra) * 100) / 100;
}

/**
 * Preço final como o Mercado Livre o calcula a partir da porcentagem.
 *
 * Ele TRUNCA o centavo, não arredonda: 2.773,90 com 41% de desconto vira
 * 1.137,29 na planilha, e não 1.137,30. Arredondar aqui deixaria o preço um
 * centavo ABAIXO da tabela em metade dos casos — o suficiente para a linha
 * voltar recusada, ou pior, entrar no ar fora da margem.
 */
export function precoDaPorcentagem(original: number, pct: number): number {
  return Math.floor(original * (1 - pct / 100) * 100 + 1e-6) / 100;
}

/**
 * A porcentagem mais agressiva que ainda respeita o preço mínimo.
 *
 * Só nas campanhas que NÓS criamos. Ali a porcentagem é nossa de escolher,
 * e o preço final é consequência dela — ao contrário das campanhas do
 * canal, onde o preço vem proposto e só se aceita ou recusa.
 *
 * "Mais agressiva" porque o objetivo declarado é o menor preço que a tabela
 * aguenta: ganhar exposição sem furar a margem. O passo é de um ponto
 * inteiro porque o canal não aceita decimal na porcentagem, então o preço
 * alcançável é quantizado — nem sempre dá para encostar no alvo exato.
 *
 * Devolve `null` quando nem o desconto mínimo do canal cabe: aí o anúncio
 * já está sendo vendido perto do mínimo, e participar exigiria vender
 * abaixo dele.
 */
export function melhorPorcentagem(
  original: number,
  alvo: number,
  descontoMinimo = 1 - PISO
): { pct: number; preco: number } | null {
  if (!(original > 0) || !(alvo > 0)) return null;

  /*
   * O épsilon não é supérstição: `1 - PISO` dá 0,050000000000000044, e um
   * `Math.ceil` cru sobre isso devolve 6 em vez de 5. O desconto mínimo do
   * canal viraria 6%, e todo item que só cabe com exatamente 5% seria
   * recusado sem motivo.
   */
  const minimo = Math.max(1, Math.ceil(descontoMinimo * 100 - 1e-9));

  /*
   * O teto vem da desigualdade `original × (1 − n/100) ≥ alvo`. O épsilon
   * cobre o lixo de ponto flutuante: sem ele, um alvo que cai exatamente
   * num ponto inteiro perde esse ponto por um resto de 1e-13.
   */
  let n = Math.floor(100 * (1 - alvo / original) + 1e-9);
  if (n > 100) n = 100;

  /*
   * A truncagem do centavo pode empurrar o preço um centavo abaixo do alvo
   * justamente no ponto limite. Recua um ponto quando isso acontece — é
   * mais barato ceder um ponto de desconto que furar a margem.
   */
  while (n >= minimo && precoDaPorcentagem(original, n) < alvo) n--;

  if (n < minimo) return null;
  return { pct: n, preco: precoDaPorcentagem(original, n) };
}

/**
 * O que o motor decide sobre um item.
 *
 * Declarado em vez de inferido: cada caso devolve um subconjunto diferente
 * de campos, e a união inferida escondia `newPercentage` de quem chamava —
 * o compilador recusava ler o campo que o Caso C acabara de preencher.
 */
export interface ResultadoItem {
  action: string;
  /** Vazio quando deu certo; o motivo da recusa quando não. */
  pendencia: string;
  /** Preço a escrever, ou `null` quando este caso não mexe no preço. */
  newPrice: number | null;
  /** Porcentagem a escrever. Só o Caso C a usa. */
  newPercentage?: number | null;
  tabelaCalculada?: number;
}

/** O nosso mínimo naquela comissão, já com o aumento quando ele está ligado. */
export function getPrecoTabela(data: FormulaBaseData, sku: string, mlb: string, comissao: number): number | null {
  const preco = precoSemAumento(data, sku, mlb, comissao);
  const aumento = aumentoDoMinimo(data);
  return preco == null || aumento === 0 ? preco : r2(preco * (1 + aumento));
}

function precoSemAumento(data: FormulaBaseData, sku: string, mlb: string, comissao: number): number | null {
  const tabela = precoDaFormula(data, sku, mlb, comissao);
  const modo = data.regra?.modo ?? "tabela";
  if (modo === "tabela") return tabela;
  const margem = precoDaMargem(data, sku, comissao);
  if (modo === "margem") return margem;
  // "maior": sem custo cadastrado, a tabela sozinha decide.
  if (margem == null) return tabela;
  if (tabela == null) return margem;
  return Math.max(tabela, margem);
}

/**
 * O "preço de tabela" que a margem pede.
 *
 * A convenção do motor é que a tabela é o preço PRETENDIDO e a tolerância
 * diz quanto dele se aceita abrir. A regra de margem não dá um preço
 * pretendido — ela calcula o FUNDO, o preço que deixa exatamente a margem
 * mínima. Para o mesmo campo de tolerância significar a mesma coisa nas
 * duas réguas, a "tabela" da margem é o preço que, abrindo a tolerância
 * inteira, para exatamente no fundo.
 *
 * Daí a divisão. Ela era por PISO fixo (95%), o que só acertava quando a
 * tolerância era exatamente 5%: com 10% cadastrados, a referência subia 5%
 * e a oferta descia 10%, e o item entrava 4 pontos abaixo da margem pedida
 * — o oposto do que esta divisão existe para garantir. Agora divide pela
 * tolerância que está valendo, e aí qualquer valor cai em cima da margem.
 */
export function precoDaMargem(data: FormulaBaseData, sku: string, comissao: number): number | null {
  const c = data.custos?.get(sku.trim().toUpperCase());
  if (!c || !data.regra) return null;
  const restante = 100 - comissao * 100 - c.impostoPct - (c.margemMinimaPct ?? data.regra.margemMinima);
  if (restante <= 0) return null;
  const precoMargem = ((c.mercadoria + c.embalagem + c.frete) * 100) / restante;
  /*
   * Usado como PISO, o número já é o mínimo: subir a referência
   * recusaria oferta que cobre a margem pedida. A tolerância, se houver,
   * desce dele — e aí ela fura a margem de propósito, que é o que esse
   * modo quer dizer.
   */
  if (data.regra.furaMargem ?? data.regra.comoUsar === "piso") return Math.round(precoMargem * 100) / 100;

  /* Como ALVO, a referência é o preço que, abrindo a tolerância inteira,
     chega exatamente no fundo. Tolerância de 100% não tem referência
     possível — cai no fundo, que é o mais perto do pedido. */
  const folga = tolerancia(data, 1 - PISO);
  if (folga >= 1) return Math.round(precoMargem * 100) / 100;
  return Math.round((precoMargem / (1 - folga)) * 100) / 100;
}

/** Por que não há preço mínimo — muda conforme a regra. */
function semPreco(data: FormulaBaseData): string {
  if (data.regra?.modo === "margem") return "sem custo cadastrado (Financeiro › Custos)";
  return data.regra?.comoUsar === "piso" ? "sem piso cadastrado para este SKU" : "sem preço de tabela";
}

/**
 * A tolerância da empresa, em fração. O argumento `padrao` é o que vale
 * sem cadastro: o desconto mínimo do canal na leitura "alvo"
 * (comportamento antigo) e zero na leitura "piso".
 */
function tolerancia(data: FormulaBaseData, padrao: number): number {
  const p = data.regra?.toleranciaPct;
  if (p == null || !Number.isFinite(p)) return padrao;
  return Math.min(0.5, Math.max(0, p / 100));
}

/** A tolerância que decide de verdade, para a tela mostrar o mesmo número do motor. */
export function toleranciaEfetiva(data: FormulaBaseData): number {
  return tolerancia(data, data.regra?.comoUsar === "piso" ? 0 : CONFIG_PADRAO.descontoMinimo);
}

const r2 = (v: number) => Math.round(v * 100) / 100;
/* Com separador de milhar: estes textos vão para a tela de revisão, e
   "R$ 1484,87" ao lado de "R$ 1.563,02" se lê como outro número. */
const reais = (v: number) =>
  `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function precoDaFormula(data: FormulaBaseData, sku: string, mlb: string, comissao: number): number | null {
  const k = Math.round(comissao * 1000) / 1000;
  
  if (data.precosSKU.has(sku)) {
    const row = data.precosSKU.get(sku)!;
    if (row[k] !== undefined) return row[k];
  }
  
  if (data.precosMLB.has(mlb)) {
    const row = data.precosMLB.get(mlb)!;
    if (row[k] !== undefined) return row[k];
  }
  
  return null;
}

export function processItem(
  mlb: string,
  sku: string,
  saleFee: number | null,
  finalPrice: number | null,
  originalPrice: number | null,
  data: FormulaBaseData,
  positiveAction: string = "Participar",
  negativeAction: string = "Não participar",
  extraDiscount: number = 0,
  config: ConfigCanal = CONFIG_PADRAO,
  /**
   * A campanha foi criada por NÓS, não proposta pelo canal.
   *
   * Muda o que é ajustável. Nas campanhas do canal o preço vem proposto e a
   * decisão é binária; na nossa, a porcentagem é nossa, e o preço final é
   * consequência dela. Por isso aqui o sistema pode mexer PARA CIMA
   * também — subir o desconto quando a tabela ainda aguenta é o que
   * transforma um "não participar" por preço ruim em participação no melhor
   * preço possível.
   */
  campanhaPropria: boolean = false
): ResultadoItem {
  const chaves = chavesDe(data);
  // Caso C: campanha nossa — a porcentagem é a alavanca
  if (campanhaPropria) {
    return itemCampanhaPropria(
      mlb, sku, originalPrice, finalPrice, data, positiveAction, negativeAction, extraDiscount, config
    );
  }

  // Caso A: Com Redução de Tarifa
  if (saleFee !== null && saleFee > 0) {
    if (!chaves.reducao) return { action: negativeAction, pendencia: "regra desligada: entrar com redução de tarifa", newPrice: null };
    if (!usaTolerancia(data, "reducao")) data = semTolerancia(data);
    if (!finalPrice) return { action: negativeAction, pendencia: "redução ou preço final ausente", newPrice: null };
    
    /*
     * A alíquota CHEIA do anúncio, da qual a redução é descontada.
     *
     * Vem do cadastro por anúncio quando existe — no Meli é a aba Base
     * MLB. Num canal sem cadastro por anúncio, cai na alíquota do próprio
     * canal, que é o caso da maioria: uma taxa só para tudo. Era isso que
     * antes obrigava todo canal a ter uma "Base MLB".
     */
    const entry = data.baseMlb.get(mlb);
    const cheia =
      entry?.padrao ||
      config.comissaoPorTipo[norm(entry?.tipo ?? "")] ||
      config.comissaoPorTipo.geral;

    if (!cheia) {
      return {
        action: negativeAction,
        pendencia: "sem alíquota cheia para este anúncio nem para o canal",
        newPrice: null,
      };
    }

    const reduzida = saleFee / finalPrice;
    const considerar = faixaDaComissao(cheia - reduzida, config.comissaoMinima);

    const tabela = getPrecoTabela(data, sku, mlb, considerar);
    if (tabela === null) return { action: negativeAction, pendencia: `${semPreco(data)} para a comissão ${(considerar*100).toFixed(1)}%`, newPrice: null };

    /*
     * Piso não tem tolerância.
     *
     * Na leitura "alvo" os 5% são o desconto que o canal pode arrancar de
     * um preço PRETENDIDO, e aceitá-los é negociação. Com piso, os mesmos
     * 5% seriam aceitar vender abaixo do mínimo — o oposto do que o número
     * existe para impedir. Num item de R$ 1.080 de piso, 5% é R$ 54 que
     * ninguém decidiu abrir mão.
     */
    if (data.regra?.comoUsar === "piso") {
      const folga = tolerancia(data, 0);
      const minimo = tabela * (1 - folga);
      if (finalPrice >= minimo - 0.01) {
        return { action: positiveAction, pendencia: "", newPrice: precoMenor(data, "reducao", tabela, folga, finalPrice), tabelaCalculada: tabela };
      }
      return {
        action: negativeAction,
        pendencia: `proposta de ${reais(finalPrice)} abaixo do piso de ${reais(minimo)} na tarifa reduzida de ${(considerar * 100).toFixed(1)}%`,
        newPrice: null,
        tabelaCalculada: tabela,
      };
    }

    // Tolerância do canal: aceita a oferta que chega até o desconto mínimo
    // abaixo da tabela. No Meli são os 5% de sempre.
    const folgaAceita = tolerancia(data, config.descontoMinimo);
    const limite = tabela * (1 - folgaAceita);
    const aprovado = tabela - finalPrice < 0 || finalPrice >= limite;
    return {
      action: aprovado ? positiveAction : negativeAction,
      /*
       * A recusa por preço precisa dizer os números que a decidiram.
       * Sem isto ela ia para o histórico como "reprovado" e nada mais —
       * 4.063 das 4.509 recusas gravadas estavam assim.
       */
      pendencia: aprovado
        ? ""
        : `proposta de ${reais(finalPrice)} abaixo do mínimo de ${reais(limite)} ` +
          `(tabela ${reais(tabela)} na tarifa reduzida, menos ${(folgaAceita * 100).toFixed(1)}% de tolerância)`,
      /*
       * Baixar com redução: `processar.ts` só escreve onde o canal deixa.
       * O mínimo usado é o da tarifa reduzida de agora. Se o Meli mantiver
       * os mesmos reais de redução no preço menor, a tarifa cai mais ainda
       * e o mínimo também: este é o lado seguro das duas contas.
       */
      newPrice: aprovado ? precoMenor(data, "reducao", tabela, folgaAceita, finalPrice) : null,
      tabelaCalculada: tabela
    };
  } 
  // Caso B: Sem Redução de Tarifa
  else {
    if (!chaves.semReducao) return { action: negativeAction, pendencia: "regra desligada: entrar sem redução de tarifa", newPrice: null };
    if (!usaTolerancia(data, "semReducao")) data = semTolerancia(data);
    const entry = data.baseMlb.get(mlb);

    /*
     * A alíquota que vale sem redução.
     *
     * Onde o canal separa por tipo — o Meli — depende de clássico ou
     * premium, e sem saber qual é não há como escolher entre 11,5% e
     * 16,5%: cinco pontos mudam a faixa de preço inteira. Num canal de
     * taxa única o tipo não importa, e exigir esse cadastro recusaria a
     * planilha inteira por uma informação que não existe lá.
     *
     * O tipo vem da Fórmula base e, quando ela não traz o anúncio, do
     * catálogo lido da API (ver carregarFormulaBase). Chegar aqui sem ele
     * significa que o MLB não existe em nenhum dos dois — anúncio novo,
     * de outra conta, ou catálogo desatualizado.
     */
    let comissao: number;
    if (config.usaTipoAnuncio) {
      if (!entry || !entry.tipo) {
        return {
          action: negativeAction,
          pendencia: "anúncio não encontrado no catálogo nem na Fórmula base — sincronize o canal",
          newPrice: null,
        };
      }
      const chave = norm(entry.tipo).startsWith("cl") ? "classico" : "premium";
      comissao = config.comissaoPorTipo[chave] ?? config.comissaoPorTipo.geral;
    } else {
      comissao = entry?.padrao || config.comissaoPorTipo.geral;
    }

    if (!comissao) {
      return {
        action: negativeAction,
        pendencia: "canal sem alíquota cadastrada",
        newPrice: null,
      };
    }

    let p = getPrecoTabela(data, sku, mlb, comissao);
    
    if (p === null) return { action: negativeAction, pendencia: semPreco(data), newPrice: null };

    /*
     * Base de PISO: o mínimo é o menor preço que a operação aguenta.
     *
     * Quem escolheu esta régua quer descer até lá para ganhar exposição —
     * mas só até lá, e só quando precisa. Se o canal já propõe um preço
     * acima do mínimo, escrever o mínimo é abrir desconto que ninguém
     * pediu: na 11.11 da Imprimil seriam 35 centavos por unidade no
     * REV_PACK10, onde o canal já oferecia 15,58 contra um mínimo de
     * 15,23. A proposta dele é a melhor margem disponível na campanha.
     *
     * Então o mínimo é PISO de aceitação, não preço a propor:
     *
     *   proposta no piso ou acima → participa no preço do canal
     *   proposta abaixo do piso   → fica de fora, dizendo de quanto foi
     *
     * Escrever o mínimo por cima de uma proposta mais alta, além de
     * entregar margem, era recusado: subir o preço nenhuma campanha do
     * canal aceita (ver o guarda em `processar.ts`).
     */
    if (data.regra?.comoUsar === "piso") {
      const minimo = r2(p * (1 - tolerancia(data, 0)));

      /*
       * Acima do preço publicado não há promoção a fazer: participar
       * exigiria AUMENTAR o preço, e o canal recusa qualquer desconto
       * abaixo do mínimo dele. O item vai para a revisão com o motivo.
       */
      if (originalPrice && minimo > originalPrice) {
        return {
          action: negativeAction,
          pendencia: `preço mínimo de ${reais(minimo)} acima do preço publicado de ${reais(originalPrice)} — sem espaço para desconto`,
          newPrice: null,
          tabelaCalculada: p,
        };
      }

      /*
       * O desconto extra é um pedido explícito de descer abaixo do piso, e
       * vale aqui também. Este ramo devolvia antes de chegar ao cálculo
       * dele: quem ligava o interruptor e pedia 10% de desconto extra não
       * recebia aviso nenhum e a planilha saía sem desconto nenhum.
       *
       * Parte do piso já com a tolerância aplicada — não de `precoComExtra`,
       * que desconta o mínimo do canal primeiro: aqui o número JÁ é o
       * fundo, e descontá-lo de novo tiraria 5% que ninguém pediu.
       */
      if (extraDiscount > 0) {
        const comExtra = r2(minimo * (1 - extraDiscount));
        return { action: positiveAction, pendencia: "", newPrice: comExtra, tabelaCalculada: p };
      }

      if (finalPrice != null && finalPrice > 0) {
        if (finalPrice >= minimo - 0.01) {
          return {
            action: positiveAction,
            pendencia: "",
            newPrice: precoMenor(data, "semReducao", p, tolerancia(data, 0), finalPrice),
            tabelaCalculada: p,
          };
        }
        return {
          action: negativeAction,
          pendencia: `proposta de ${reais(finalPrice)} abaixo do piso de ${reais(minimo)}`,
          newPrice: null,
          tabelaCalculada: p,
        };
      }

      /* Sem proposta na planilha não há o que comparar: escreve o mínimo,
         que é o comportamento de quando esta régua foi criada. */
      return { action: positiveAction, pendencia: "", newPrice: minimo, tabelaCalculada: p };
    }

    /*
     * Sem desconto extra, a oferta é a tabela cheia — comportamento que já
     * vinha do sistema anterior e não foi pedido para mudar.
     *
     * COM desconto extra, ele parte do PISO, não da tabela. Partir da
     * tabela deixaria o resultado 5% acima do pretendido: num item de mil
     * reais, R$ 45 a mais em cada anúncio de uma campanha inteira.
     */
    const newPrice =
      extraDiscount > 0
        ? precoComExtra(p, extraDiscount, config.descontoMinimo)
        : Math.round((p + 1e-9) * 100) / 100;

    /*
     * A TOLERÂNCIA VALE AQUI TAMBÉM.
     *
     * É o que a documentação da leitura "alvo" sempre disse: o motor
     * propõe o preço-alvo "e aceita a contraproposta do canal até 5%
     * abaixo dele". A parte da aceitação nunca tinha sido escrita neste
     * caso — a tolerância só agia onde a tarifa vinha reduzida. Sem
     * redução, o preço-alvo era escrito por cima da proposta sem nenhuma
     * comparação, e a tolerância que a tela promete ficava sem efeito.
     *
     * Foi o que aconteceu na 11.11 da Imprimil: tolerância de 5%
     * configurada, e as catorze linhas saíram com a tabela cheia por cima
     * de uma proposta que estava dentro dos 5%. O canal recusou todas,
     * porque propor preço mais alto que o dele é contrapropor um desconto
     * menor.
     *
     * Então a ordem passa a ser a que o número descreve:
     *
     *   proposta dentro da tolerância → participa NO PREÇO DO CANAL. É o
     *     melhor desfecho possível: entra na campanha e com a margem mais
     *     alta que ela permite, porque a proposta dele é maior que a nossa.
     *
     *   proposta fora da tolerância → fica de fora, dizendo de quanto foi.
     *
     * O desconto extra continua escrevendo: ele é um pedido explícito de
     * descer mais, e descer o canal aceita.
     */
    if (extraDiscount <= 0 && finalPrice != null && finalPrice > 0) {
      const folga = tolerancia(data, config.descontoMinimo);
      const minimo = r2(p * (1 - folga));
      if (finalPrice >= minimo - 0.01) {
        return {
          action: positiveAction,
          pendencia: "",
          newPrice: precoMenor(data, "semReducao", p, folga, finalPrice),
          tabelaCalculada: p,
        };
      }
      return {
        action: negativeAction,
        pendencia:
          `proposta de ${reais(finalPrice)} abaixo do mínimo de ${reais(minimo)} ` +
          `(tabela ${reais(p)} menos ${(folga * 100).toFixed(1)}% de tolerância)`,
        newPrice: null,
        tabelaCalculada: p,
      };
    }

    // Preço de tabela ACIMA do preço já publicado: participar exigiria
    // AUMENTAR o preço, e promoção é desconto. O canal recusa qualquer
    // desconto abaixo de 5%, então mandar "participar" só gera erro no
    // retorno. Recusa aqui e não toca no preço — o item vai para a lista
    // de revisão com a tag correspondente.
    if (originalPrice && newPrice > originalPrice) {
      return {
        action: negativeAction,
        pendencia: "Preço de tabela acima do preço publicado — sem espaço para desconto",
        newPrice: null,
        tabelaCalculada: p,
      };
    }

    return {
      action: positiveAction,
      pendencia: "",
      newPrice,
      tabelaCalculada: p
    };
  }
}

/**
 * Caso C — a campanha é nossa, e a porcentagem é o que se ajusta.
 *
 * Nas campanhas do canal (A e B) a comissão pode vir reduzida como
 * contrapartida, e é isso que o motor precisa descobrir antes de achar a
 * faixa de preço. Aqui não há contrapartida nenhuma: quem criou a promoção
 * fomos nós, então a comissão é a CHEIA do tipo do anúncio — 11,5% no
 * clássico, 16,5% no premium.
 *
 * A diferença de comportamento que importa: o sistema mexe nos DOIS
 * sentidos. Se o desconto que está na planilha deixa o preço abaixo da
 * tabela, ele diminui; se sobra margem, ele aumenta. Antes, um preço abaixo
 * da tabela virava "Não participar" e o anúncio ficava fora da campanha —
 * quando bastava ajustar a porcentagem para caber.
 */
function itemCampanhaPropria(
  mlb: string,
  sku: string,
  originalPrice: number | null,
  finalPrice: number | null,
  data: FormulaBaseData,
  positiveAction: string,
  negativeAction: string,
  extraDiscount: number,
  config: ConfigCanal
): ResultadoItem {
  const chaves = chavesDe(data);
  if (!chaves.nossa) return { action: negativeAction, pendencia: "regra desligada: entrar em campanha nossa", newPrice: null, newPercentage: null };
  if (!originalPrice || originalPrice <= 0) {
    return { action: negativeAction, pendencia: "sem preço original", newPrice: null, newPercentage: null };
  }

  const entry = data.baseMlb.get(mlb);

  /*
   * A alíquota cheia do anúncio. Onde o canal separa por tipo — o Meli —
   * sem o cadastro não há como saber se são 11,5% ou 16,5%, e cinco pontos
   * mudam a faixa de preço inteira. Recusar é mais honesto que adivinhar.
   *
   * O tipo vem da Fórmula base ou do catálogo da API; faltar nos dois é
   * MLB desconhecido, não falta de cadastro manual.
   */
  let comissao: number;
  if (config.usaTipoAnuncio) {
    if (!entry || !entry.tipo) {
      return {
        action: negativeAction,
        pendencia: "anúncio não encontrado no catálogo nem na Fórmula base — sincronize o canal",
        newPrice: null,
        newPercentage: null,
      };
    }
    const chave = norm(entry.tipo).startsWith("cl") ? "classico" : "premium";
    comissao = config.comissaoPorTipo[chave] ?? config.comissaoPorTipo.geral;
  } else {
    comissao = entry?.padrao || config.comissaoPorTipo.geral;
  }

  if (!comissao) {
    return { action: negativeAction, pendencia: "canal sem alíquota cadastrada", newPrice: null, newPercentage: null };
  }

  const tabela = getPrecoTabela(data, sku, mlb, comissao);
  if (tabela === null) {
    return { action: negativeAction, pendencia: semPreco(data), newPrice: null, newPercentage: null };
  }

  const limite = r2(tabela * (1 - toleranciaDoCaso(data, "nossa")));

  /* Preço da planilha mantido: só entra se couber. */
  if (chaves.nossaPreco === "canal") {
    const cabe = finalPrice != null && finalPrice >= limite - 0.01;
    return {
      action: cabe ? positiveAction : negativeAction,
      pendencia: cabe ? "" : finalPrice == null ? "sem preço na planilha" : `preço da planilha ${reais(finalPrice)} abaixo do mínimo de ${reais(limite)}`,
      newPrice: null,
      newPercentage: null,
      tabelaCalculada: tabela,
    };
  }

  /*
   * O alvo é a tabela cheia, ou o mínimo menos a tolerância quando a pessoa
   * escolheu descer até lá. O desconto extra, quando alguém o informa, é
   * uma decisão consciente de ir abaixo dela — e parte do PISO, igual ao
   * Caso B, para não ficar 5% acima do pretendido.
   */
  const alvo =
    extraDiscount > 0
      ? precoComExtra(tabela, extraDiscount, config.descontoMinimo)
      : chaves.nossaPreco === "tolerancia" ? limite : r2(tabela);

  /* O mínimo não dá os 5% que o canal exige, mas a tolerância dá: entra no
     menor desconto possível, sem gastar a tolerância inteira. */
  const pctMinimo = Math.max(1, Math.ceil(config.descontoMinimo * 100 - 1e-9));
  const precoNoPctMinimo = precoDaPorcentagem(originalPrice, pctMinimo);
  const melhor =
    melhorPorcentagem(originalPrice, alvo, config.descontoMinimo) ??
    (extraDiscount <= 0 && precoNoPctMinimo >= limite - 0.01 ? { pct: pctMinimo, preco: precoNoPctMinimo } : null);

  if (!melhor) {
    return {
      action: negativeAction,
      pendencia:
        `preço mínimo R$ ${alvo.toFixed(2)} exige desconto abaixo de ` +
        `${Math.ceil(config.descontoMinimo * 100)}% — o canal não aceita`,
      newPrice: null,
      newPercentage: null,
      tabelaCalculada: tabela,
    };
  }

  return {
    action: positiveAction,
    pendencia: "",
    newPrice: melhor.preco,
    newPercentage: melhor.pct,
    tabelaCalculada: tabela,
  };
}

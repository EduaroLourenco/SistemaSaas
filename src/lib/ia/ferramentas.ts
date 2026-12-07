import "server-only";
import { clienteServidor } from "@/lib/supabase/servidor";
import { paginar } from "@/lib/dados/paginar";
import { carregarExclusoes, aplicar } from "@/lib/dados/exclusoes";
import { operacaoPadrao } from "@/lib/dados/operacao";
import { carregarEnvios } from "@/lib/dados/envios-meli";
import { carregarPromocoesNoCanal } from "@/lib/dados/promocoes-no-canal";
import { carregarAcompanhamento } from "@/lib/dados/acompanhamento";

/**
 * As ferramentas que o Claude usa para consultar a operação.
 *
 * O modelo NÃO recebe os dados no prompt. Recebe estas funções e decide
 * quais chamar. A diferença não é de estilo:
 *
 *  - são 6.500 pedidos e 7.300 itens. Não cabem no contexto, e resumir
 *    antes seria escolher pelo modelo o que ele pode olhar;
 *  - número que vem de consulta é verificável. Número que vem de um
 *    resumo colado no prompt é uma citação de segunda mão, e o modelo não
 *    tem como saber se envelheceu;
 *  - a conversa acompanha o banco. Importou agora, a próxima pergunta já
 *    enxerga.
 *
 * Toda ferramenta respeita as exclusões de análise. Se o chat contasse o
 * lote de 27/08 que as telas descartam, ele e o painel dariam respostas
 * diferentes para a mesma pergunta — e aí não dá para confiar em nenhum
 * dos dois.
 */

const n = (v: unknown) => (v == null ? 0 : Number(v)) || 0;
const r2 = (v: number) => Number(v.toFixed(2));

export type Ferramenta = {
  name: string;
  description: string;
  input_schema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties: false;
  };
};

export const FERRAMENTAS: Ferramenta[] = [
  {
    name: "contexto_operacao",
    description:
      "Panorama da operação: quais canais e contas existem, qual o período com dados, " +
      "quantos pedidos e anúncios há, e o que está fora da análise. " +
      "Chame ANTES de qualquer outra coisa quando não souber o que existe.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "vendas_por_periodo",
    description:
      "Receita, pedidos, ticket médio e cancelamento em um intervalo, agrupados por dia, " +
      "semana, mês, canal ou CONTA. Use 'conta' quando a pergunta separar as duas contas do " +
      "Mercado Livre — São Paulo (pronta entrega) e a 2ª conta (venda a prazo), que vendem " +
      "de formas diferentes. Use para tendência, comparação de períodos e ranking.",
    input_schema: {
      type: "object",
      properties: {
        de: { type: "string", description: "Data inicial, aaaa-mm-dd" },
        ate: { type: "string", description: "Data final, aaaa-mm-dd" },
        agrupar: {
          type: "string",
          enum: ["dia", "semana", "mes", "canal", "conta"],
          description:
            "Como agrupar. 'conta' separa as contas de vendedor dentro de cada canal.",
        },
        canal: {
          type: "string",
          description: "Nome do canal para filtrar. Omita para todos.",
        },
        conta: {
          type: "string",
          description:
            "Nome da conta de vendedor para filtrar, ex.: 'São Paulo'. Aceita parte do nome.",
        },
      },
      required: ["de", "ate", "agrupar"],
      additionalProperties: false,
    },
  },
  {
    name: "produtos_vendidos",
    description:
      "Ranking de SKUs por receita ou unidades num intervalo, com o preço médio praticado " +
      "e em que canais cada um vendeu. Use para curva ABC, concentração e comparação entre canais.",
    input_schema: {
      type: "object",
      properties: {
        de: { type: "string", description: "Data inicial, aaaa-mm-dd" },
        ate: { type: "string", description: "Data final, aaaa-mm-dd" },
        ordenar: { type: "string", enum: ["receita", "unidades"] },
        limite: { type: "number", description: "Quantos SKUs devolver, até 50" },
        sku: {
          type: "string",
          description: "Um SKU específico. Use para investigar um produto.",
        },
      },
      required: ["de", "ate"],
      additionalProperties: false,
    },
  },
  {
    name: "desempenho_anuncios",
    description:
      "Visitas, vendas, conversão e receita por anúncio do Mercado Livre, por semana. " +
      "Use para entender queda de conversão, tráfego e comparar Clássico com Premium.",
    input_schema: {
      type: "object",
      properties: {
        semanas: {
          type: "number",
          description: "Quantas semanas recentes trazer. Padrão 8.",
        },
        mlb: { type: "string", description: "Código do anúncio, ex.: MLB1234567890" },
        sku: { type: "string", description: "Filtra os anúncios deste SKU" },
        tipo: { type: "string", enum: ["classico", "premium"] },
        ordenar: { type: "string", enum: ["visitas", "vendas", "conversao", "receita"] },
        limite: { type: "number", description: "Quantos anúncios devolver, até 40" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "cancelamentos",
    description:
      "Cancelamento por canal, por conta de vendedor ou por SKU num intervalo: quantidade, " +
      "valor e taxa. Use quando a pergunta for sobre pedido cancelado, devolução ou " +
      "faturamento que voltou.",
    input_schema: {
      type: "object",
      properties: {
        de: { type: "string", description: "Data inicial, aaaa-mm-dd" },
        ate: { type: "string", description: "Data final, aaaa-mm-dd" },
        por: { type: "string", enum: ["canal", "conta", "sku"] },
      },
      required: ["de", "ate"],
      additionalProperties: false,
    },
  },
  {
    name: "envios_pendentes",
    description:
      "Envios do Mercado Livre que ainda não saíram: atrasados, para hoje, amanhã e depois, " +
      "com pedido, conta, prazo e produtos. Traz a hora da leitura; diga-a se não for de hoje.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "promocoes_no_ar",
    description:
      "Promoções do Mercado Livre no ar, agendadas e encerradas há até 15 dias, inclusive " +
      "pré-acordo do consultor e relâmpago por dia, com datas e número de anúncios.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "gatilhos_do_periodo",
    description:
      "A pauta do acompanhamento do Mercado Livre (só Meli) num período contra o anterior de mesmo tamanho: " +
      "total antes e agora, para onde foi a diferença (produtos que zeraram, que passaram a vender, estoque, " +
      "visitas, conversão, preço), o dia que mais pesou e os pontos de atenção por produto, do maior impacto em R$ " +
      "ao menor. Use para 'por que caiu', 'o que mudou na semana' e 'o que fazer primeiro'. Hipótese é hipótese: diga.",
    input_schema: {
      type: "object",
      properties: {
        de: { type: "string", description: "Início, AAAA-MM-DD" },
        ate: { type: "string", description: "Fim, AAAA-MM-DD (inclusive)" },
      },
      required: ["de", "ate"],
      additionalProperties: false,
    },
  },
];

/* ══════════════════════════════════════════════════════════════
   Execução
   ══════════════════════════════════════════════════════════════ */

export async function executar(
  nome: string,
  entrada: Record<string, unknown>
): Promise<unknown> {
  switch (nome) {
    case "contexto_operacao":
      return contexto();
    case "vendas_por_periodo":
      return vendas(entrada as never);
    case "produtos_vendidos":
      return produtos(entrada as never);
    case "desempenho_anuncios":
      return anuncios(entrada as never);
    case "cancelamentos":
      return cancelamentos(entrada as never);
    case "envios_pendentes":
      return enviosPendentes();
    case "promocoes_no_ar":
      return promocoesNoAr();
    case "gatilhos_do_periodo":
      return gatilhosDoPeriodo(entrada as never);
    default:
      return { erro: `Ferramenta desconhecida: ${nome}` };
  }
}

async function gatilhosDoPeriodo({ de, ate }: { de: string; ate: string }) {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!iso.test(de) || !iso.test(ate) || de > ate) return { erro: "Datas inválidas: use AAAA-MM-DD, início antes do fim." };
  const d = await carregarAcompanhamento(de, ate);
  const dias = d.serie.map((p) => ({ dia: p.dia, receita: p.receita, diaAnterior: p.diaAnterior, receitaAnterior: p.receitaAnterior }));
  return {
    periodo: { de: d.de, ate: d.ate }, comparadoCom: { de: d.deAnterior, ate: d.ateAnterior },
    aviso: d.aviso,
    receita: { antes: r2(d.totais.antes.receita), agora: r2(d.totais.agora.receita) },
    paraOndeFoi: d.ponte?.partes ?? [],
    produtosQueFazem80PorCento: d.ponte?.concentracao ?? null,
    diaADia: dias,
    // Os 25 primeiros bastam: a lista vem do maior impacto ao menor.
    pontos: d.gatilhos.slice(0, 25).map((g) => ({
      nome: g.nome, impactoReais: r2(g.impacto), produto: g.item ? `${g.item.sku} · ${g.item.titulo}` : null,
      texto: g.texto, hipotese: !!g.hipotese, telaParaAgir: g.destino,
    })),
  };
}

async function enviosPendentes() {
  const d = await carregarEnvios();
  const ordem = [...d.envios].sort((a, b) => (a.dias ?? 999) - (b.dias ?? 999));
  const conta = (f: (n: number) => boolean) => d.envios.filter((e) => e.dias != null && f(e.dias)).length;
  return {
    leitura: d.geradoEm,
    hoje: d.hoje,
    total: d.envios.length,
    atrasados: conta((n) => n < 0),
    paraHoje: conta((n) => n === 0),
    amanha: conta((n) => n === 1),
    depois: conta((n) => n >= 2),
    contasSemResposta: d.falhas,
    primeiros: ordem.slice(0, 30).map((e) => ({
      pedido: e.pedido, conta: e.conta, limite: e.limite, limiteE: e.origem === "entrega" ? "entrega prometida" : "despacho", dias: e.dias, situacao: e.situacao,
      itens: e.itens.map((i) => `${i.quantidade}x ${i.sku ?? i.titulo}`),
    })),
  };
}

async function promocoesNoAr() {
  const op = await operacaoPadrao();
  if (!op) return { erro: "Nenhuma operação acessível." };
  const sb = await clienteServidor();
  const { data } = await sb.from("contas_canal").select("id").eq("operacao_id", op.id);
  const lista = await carregarPromocoesNoCanal(sb, (data ?? []).map((c) => c.id as string), new Map());
  return lista.map((p) => ({
    nome: p.nome, grupo: p.grupo, situacao: p.situacao, inicio: p.inicio, fim: p.fim,
    anuncios: p.anuncios, leitura: p.lidoEm,
  }));
}

type Pedido = {
  id: string;
  data: string;
  cancelado: boolean;
  total: string | number;
  conta_canal_id: string;
};

/** Pedidos já sem o que está excluído da análise, com o canal anotado. */
async function pedidosLimpos(de?: string, ate?: string) {
  const sb = await clienteServidor();

  const [brutos, { data: contasRaw }, exclusoes] = await Promise.all([
    paginar(() => {
      let q = sb
        .from("pedidos")
        .select("id,data,cancelado,total,conta_canal_id")
        .order("data", { ascending: true });
      if (de) q = q.gte("data", de);
      if (ate) q = q.lte("data", ate);
      return q;
    }),
    sb.from("contas_canal").select("id,nome,canal_id,canais(nome)").limit(200),
    carregarExclusoes(),
  ]);

  type Conta = {
    id: string;
    nome: string;
    canal_id: string;
    canais: { nome: string } | null;
  };
  const contas = (contasRaw ?? []) as unknown as Conta[];
  const porConta = new Map(contas.map((c) => [c.id, c]));

  const anotados = (brutos as unknown as Pedido[]).map((p) => {
    const c = porConta.get(p.conta_canal_id);
    return {
      ...p,
      canalId: c?.canal_id ?? null,
      contaCanalId: p.conta_canal_id,
      canal: c?.canais?.nome ?? "Outros",
      conta: c?.nome ?? "",
    };
  });

  const { mantidas, removidas } = aplicar(anotados, exclusoes);
  return { pedidos: mantidas, removidas, exclusoes, contas, sb };
}

async function contexto() {
  const { pedidos, exclusoes, contas, sb } = await pedidosLimpos();

  const [{ count: anunciosQtd }, { count: desempenhoQtd }] = await Promise.all([
    sb.from("anuncios").select("id", { count: "exact", head: true }),
    sb
      .from("anuncio_desempenho_semanal")
      .select("id", { count: "exact", head: true }),
  ]);

  const porCanal = new Map<string, number>();
  for (const p of pedidos) porCanal.set(p.canal, (porCanal.get(p.canal) ?? 0) + 1);

  return {
    periodo: pedidos.length
      ? { de: pedidos[0].data, ate: pedidos[pedidos.length - 1].data }
      : null,
    pedidos: pedidos.length,
    anuncios: anunciosQtd ?? 0,
    semanas_desempenho: desempenhoQtd ?? 0,
    canais: [...porCanal.entries()]
      .map(([canal, qtd]) => ({ canal, pedidos: qtd }))
      .sort((a, b) => b.pedidos - a.pedidos),
    // Todas as contas, agrupadas por canal. Antes só as do Mercado Livre
    // apareciam, e o modelo concluía — corretamente — que não havia como
    // separar contas em canal nenhum.
    contas_por_canal: [
      ...contas.reduce((mapa, c) => {
        const canal = c.canais?.nome ?? "Outros";
        mapa.set(canal, [...(mapa.get(canal) ?? []), c.nome]);
        return mapa;
      }, new Map<string, string[]>()),
    ]
      .map(([canal, nomes]) => ({ canal, contas: nomes }))
      .filter((x) => x.contas.length > 1 || x.canal === "Mercado Livre"),
    fora_da_analise: exclusoes.map((e) => ({
      de: e.dataInicio,
      ate: e.dataFim,
      canal: e.canal ?? "todos",
      motivo: e.motivo,
    })),
    aviso:
      "Para separar as duas contas do Mercado Livre, use agrupar='conta' em " +
      "vendas_por_periodo ou por='conta' em cancelamentos. " +
      "Visitas só existem para o Mercado Livre. Os demais canais não têm esse dado, " +
      "então conversão não é calculável para eles. Custo de produto não está cadastrado, " +
      "então margem não é calculável em canal nenhum.",
  };
}

function chaveGrupo(data: string, agrupar: string): string {
  if (agrupar === "mes") return data.slice(0, 7);
  if (agrupar === "semana") {
    const d = new Date(data + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  }
  return data;
}

async function vendas(a: {
  de: string;
  ate: string;
  agrupar: "dia" | "semana" | "mes" | "canal" | "conta";
  canal?: string;
  conta?: string;
}) {
  const { pedidos, removidas } = await pedidosLimpos(a.de, a.ate);

  const contem = (alvo: string, busca?: string) =>
    !busca || alvo.toLowerCase().includes(busca.toLowerCase());

  const filtrados = pedidos.filter(
    (p) => contem(p.canal, a.canal) && contem(p.conta, a.conta)
  );

  type G = {
    chave: string;
    pedidos: number;
    receita: number;
    cancelados: number;
    valorCancelado: number;
  };
  const grupos = new Map<string, G>();

  for (const p of filtrados) {
    // Na visão por conta o rótulo leva o canal junto: várias contas se
    // chamam "Conta principal", e sem o canal a linha não diz de quem é.
    const chave =
      a.agrupar === "canal"
        ? p.canal
        : a.agrupar === "conta"
        ? `${p.canal} · ${p.conta}`
        : chaveGrupo(String(p.data).slice(0, 10), a.agrupar);
    const g =
      grupos.get(chave) ??
      { chave, pedidos: 0, receita: 0, cancelados: 0, valorCancelado: 0 };
    g.pedidos += 1;
    g.receita += n(p.total);
    if (p.cancelado) {
      g.cancelados += 1;
      g.valorCancelado += n(p.total);
    }
    grupos.set(chave, g);
  }

  const linhas = [...grupos.values()]
    .map((g) => ({
      ...g,
      receita: r2(g.receita),
      valorCancelado: r2(g.valorCancelado),
      receitaLiquida: r2(g.receita - g.valorCancelado),
      ticketMedio: g.pedidos > g.cancelados ? r2((g.receita - g.valorCancelado) / (g.pedidos - g.cancelados)) : 0,
      taxaCancelamento: g.receita ? r2((g.valorCancelado * 100) / g.receita) : 0,
    }))
    .sort((x, y) =>
      a.agrupar === "canal" || a.agrupar === "conta"
        ? y.receita - x.receita
        : x.chave.localeCompare(y.chave)
    );

  return {
    periodo: { de: a.de, ate: a.ate },
    agrupadoPor: a.agrupar,
    linhas,
    total: {
      pedidos: filtrados.length,
      receita: r2(filtrados.reduce((s, p) => s + n(p.total), 0)),
    },
    linhasExcluidasDaAnalise: removidas,
  };
}

async function produtos(a: {
  de: string;
  ate: string;
  ordenar?: "receita" | "unidades";
  limite?: number;
  sku?: string;
}) {
  const { pedidos, sb } = await pedidosLimpos(a.de, a.ate);
  const validos = pedidos.filter((p) => !p.cancelado);
  const canalDoPedido = new Map(validos.map((p) => [p.id, p.canal]));
  const ids = validos.map((p) => p.id);

  const itens: {
    sku: string | null;
    titulo: string | null;
    quantidade: number;
    total: string | number;
    preco_unitario: string | number;
    pedido_id: string;
  }[] = [];

  for (let i = 0; i < ids.length; i += 200) {
    let q = sb
      .from("pedido_itens")
      .select("sku,titulo,quantidade,total,preco_unitario,pedido_id")
      .in("pedido_id", ids.slice(i, i + 200));
    if (a.sku) q = q.eq("sku", a.sku);
    const { data } = await q;
    itens.push(...((data ?? []) as typeof itens));
  }

  type S = {
    sku: string;
    titulo: string;
    unidades: number;
    receita: number;
    canais: Set<string>;
    somaPreco: number;
  };
  const porSku = new Map<string, S>();

  for (const it of itens) {
    const sku = it.sku ?? "(sem SKU)";
    const s =
      porSku.get(sku) ??
      { sku, titulo: it.titulo ?? "", unidades: 0, receita: 0, canais: new Set<string>(), somaPreco: 0 };
    s.unidades += it.quantidade ?? 0;
    s.receita += n(it.total);
    // Ponderado pela quantidade: média simples deixaria uma venda isolada
    // de liquidação puxar o preço do período inteiro.
    s.somaPreco += n(it.preco_unitario) * (it.quantidade ?? 0);
    const canal = canalDoPedido.get(it.pedido_id);
    if (canal) s.canais.add(canal);
    porSku.set(sku, s);
  }

  const chave = a.ordenar === "unidades" ? "unidades" : "receita";
  const lista = [...porSku.values()]
    .map((s) => ({
      sku: s.sku,
      titulo: s.titulo,
      unidades: s.unidades,
      receita: r2(s.receita),
      precoMedioPraticado: s.unidades ? r2(s.somaPreco / s.unidades) : 0,
      canais: [...s.canais].sort(),
    }))
    .sort((x, y) => (y[chave] as number) - (x[chave] as number));

  const receitaTotal = lista.reduce((s, x) => s + x.receita, 0);

  return {
    periodo: { de: a.de, ate: a.ate },
    skusDistintos: lista.length,
    receitaTotal: r2(receitaTotal),
    concentracaoTop10:
      receitaTotal > 0
        ? r2((lista.slice(0, 10).reduce((s, x) => s + x.receita, 0) * 100) / receitaTotal)
        : 0,
    produtos: lista.slice(0, Math.min(a.limite ?? 20, 50)),
  };
}

async function anuncios(a: {
  semanas?: number;
  mlb?: string;
  sku?: string;
  tipo?: "classico" | "premium";
  ordenar?: "visitas" | "vendas" | "conversao" | "receita";
  limite?: number;
}) {
  const sb = await clienteServidor();

  const [desempenho, cadastro] = await Promise.all([
    paginar(() =>
      sb
        .from("anuncio_desempenho_semanal")
        .select("anuncio_id,visitas,vendas,receita,ano_iso,semana_iso,inicio,fim")
        .order("inicio", { ascending: false })
    ),
    paginar(() =>
      sb
        .from("anuncios")
        .select("id,codigo_externo,titulo,sku_canal,tipo,preco_atual,comissao_atual")
        .order("id")
    ),
  ]);

  type D = {
    anuncio_id: string;
    visitas: number;
    vendas: number;
    receita: string | number;
    semana_iso: number;
    inicio: string;
    fim: string;
  };
  type A = {
    id: string;
    codigo_externo: string;
    titulo: string;
    sku_canal: string | null;
    tipo: string;
    preco_atual: string | number | null;
    comissao_atual: string | number | null;
  };

  const porId = new Map((cadastro as unknown as A[]).map((x) => [x.id, x]));
  const semanas = a.semanas ?? 8;

  const inicios = [
    ...new Set((desempenho as unknown as D[]).map((d) => String(d.inicio).slice(0, 10))),
  ]
    .sort()
    .slice(-semanas);
  const dentro = new Set(inicios);

  const linhas = (desempenho as unknown as D[]).filter((d) =>
    dentro.has(String(d.inicio).slice(0, 10))
  );

  type Acc = {
    mlb: string;
    titulo: string;
    sku: string;
    tipo: string;
    preco: number | null;
    tarifa: number | null;
    visitas: number;
    vendas: number;
    receita: number;
    porSemana: { semana: string; visitas: number; vendas: number; conversao: number }[];
  };
  const acc = new Map<string, Acc>();

  for (const d of linhas) {
    const info = porId.get(d.anuncio_id);
    if (!info) continue;
    if (a.mlb && info.codigo_externo !== a.mlb) continue;
    if (a.sku && info.sku_canal !== a.sku) continue;
    if (a.tipo && info.tipo !== a.tipo) continue;

    const at =
      acc.get(d.anuncio_id) ??
      {
        mlb: info.codigo_externo,
        titulo: info.titulo,
        sku: info.sku_canal ?? "",
        tipo: info.tipo,
        preco: info.preco_atual == null ? null : n(info.preco_atual),
        tarifa: info.comissao_atual == null ? null : n(info.comissao_atual),
        visitas: 0,
        vendas: 0,
        receita: 0,
        porSemana: [],
      };

    at.visitas += d.visitas ?? 0;
    at.vendas += d.vendas ?? 0;
    at.receita += n(d.receita);
    at.porSemana.push({
      semana: `S${d.semana_iso}`,
      visitas: d.visitas ?? 0,
      vendas: d.vendas ?? 0,
      conversao: d.visitas ? r2((d.vendas * 100) / d.visitas) : 0,
    });
    acc.set(d.anuncio_id, at);
  }

  const lista = [...acc.values()].map((x) => ({
    ...x,
    receita: r2(x.receita),
    conversao: x.visitas ? r2((x.vendas * 100) / x.visitas) : 0,
    porSemana: x.porSemana.sort((p, q) => p.semana.localeCompare(q.semana)),
  }));

  const chave = a.ordenar ?? "visitas";
  lista.sort((x, y) => (y[chave] as number) - (x[chave] as number));

  return {
    semanasCobertas: inicios,
    anunciosEncontrados: lista.length,
    anuncios: lista.slice(0, Math.min(a.limite ?? 15, 40)),
    aviso:
      "Visitas e conversão existem só para o Mercado Livre — é o único canal que exporta esse dado.",
  };
}

async function cancelamentos(a: {
  de: string;
  ate: string;
  por?: "canal" | "conta" | "sku";
}) {
  const { pedidos, sb } = await pedidosLimpos(a.de, a.ate);

  if (a.por === "sku") {
    const cancelados = pedidos.filter((p) => p.cancelado);
    const ids = cancelados.map((p) => p.id);
    const itens: { sku: string | null; titulo: string | null; quantidade: number; total: string | number }[] = [];
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await sb
        .from("pedido_itens")
        .select("sku,titulo,quantidade,total")
        .in("pedido_id", ids.slice(i, i + 200));
      itens.push(...((data ?? []) as typeof itens));
    }
    const porSku = new Map<string, { sku: string; titulo: string; unidades: number; valor: number }>();
    for (const it of itens) {
      const sku = it.sku ?? "(sem SKU)";
      const s = porSku.get(sku) ?? { sku, titulo: it.titulo ?? "", unidades: 0, valor: 0 };
      s.unidades += it.quantidade ?? 0;
      s.valor += n(it.total);
      porSku.set(sku, s);
    }
    return {
      periodo: { de: a.de, ate: a.ate },
      porSku: [...porSku.values()]
        .map((s) => ({ ...s, valor: r2(s.valor) }))
        .sort((x, y) => y.valor - x.valor)
        .slice(0, 30),
    };
  }

  // Por conta o rótulo leva o canal junto: várias contas se chamam
  // "Conta principal", e sem o canal a linha não diz de quem é.
  const rotulo = (p: { canal: string; conta: string }) =>
    a.por === "conta" ? `${p.canal} · ${p.conta}` : p.canal;

  const porCanal = new Map<
    string,
    { canal: string; pedidos: number; cancelados: number; receita: number; valorCancelado: number }
  >();
  for (const p of pedidos) {
    const chave = rotulo(p);
    const g =
      porCanal.get(chave) ??
      { canal: chave, pedidos: 0, cancelados: 0, receita: 0, valorCancelado: 0 };
    g.pedidos += 1;
    g.receita += n(p.total);
    if (p.cancelado) {
      g.cancelados += 1;
      g.valorCancelado += n(p.total);
    }
    porCanal.set(chave, g);
  }

  return {
    periodo: { de: a.de, ate: a.ate },
    porCanal: [...porCanal.values()]
      .map((g) => ({
        ...g,
        receita: r2(g.receita),
        valorCancelado: r2(g.valorCancelado),
        taxaQuantidade: g.pedidos ? r2((g.cancelados * 100) / g.pedidos) : 0,
        taxaValor: g.receita ? r2((g.valorCancelado * 100) / g.receita) : 0,
      }))
      .sort((x, y) => y.valorCancelado - x.valorCancelado),
  };
}

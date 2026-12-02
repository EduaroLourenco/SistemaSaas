import { contasDaSelecao, nomeDaSelecao } from "@/lib/selecao-canais";
import type { LinhaDia, CanalInfo } from "./periodo";
import { ticketMedio } from "./ticket";

/**
 * Monta o roteiro da apresentação a partir dos números do recorte.
 *
 * Cada comentário é derivado do próprio dado — quem cresceu, quanto, em
 * cima de quê. Quando o número não sustenta uma frase, o comentário diz
 * isso em vez de preencher: numa tela que vai ser lida em reunião, uma
 * frase inventada não tem como ser conferida por quem escuta.
 */

export type Slide = {
  id: string;
  titulo: string;
  subtitulo: string;
  valor: number;
  formato: "money" | "count" | "pct";
  delta: number;
  inverso?: boolean;
  comparavel?: boolean;
  disponivel?: boolean;
  comentario: string;
  tipo: "linha" | "barra";
  serie: { rotulo: string; valor: number }[];
};

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

const brl = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

const pc = (v: number) =>
  `${Math.abs(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

function variacao(atual: number, anterior: number): number {
  if (!anterior) return 0;
  return ((atual - anterior) / anterior) * 100;
}

/** "subiu 12%" / "caiu 4%" / "ficou estável". */
function movimento(d: number): string {
  if (!Number.isFinite(d) || Math.abs(d) < 1) return "ficou estável";
  return d > 0 ? `subiu ${pc(d)}` : `caiu ${pc(d)}`;
}

export type Recorte = {
  de: string;
  ate: string;
  /** Mesmo tamanho, imediatamente antes — a base de comparação. */
  deAnterior: string;
  ateAnterior: string;
};

/** O período anterior de mesmo tamanho, colado no início do atual. */
export function periodoAnterior(de: string, ate: string): { de: string; ate: string } {
  const d1 = new Date(`${de}T00:00:00Z`);
  const d2 = new Date(`${ate}T00:00:00Z`);
  const dias = Math.round((d2.getTime() - d1.getTime()) / 86400000) + 1;
  const fim = new Date(d1);
  fim.setUTCDate(fim.getUTCDate() - 1);
  const inicio = new Date(fim);
  inicio.setUTCDate(inicio.getUTCDate() - dias + 1);
  return { de: inicio.toISOString().slice(0, 10), ate: fim.toISOString().slice(0, 10) };
}

type Soma = {
  receita: number;
  pedidos: number;
  visitas: number;
  ads: number;
  cancelado: number;
  pedidosCancelados: number;
  pedidosComVisita: number;
  registros: number;
};

function somar(linhas: LinhaDia[], de: string, ate: string, alvo?: string[]): Soma {
  const t: Soma = {
    receita: 0, pedidos: 0, visitas: 0, ads: 0, cancelado: 0,
    pedidosCancelados: 0, pedidosComVisita: 0, registros: 0,
  };
  for (const l of linhas) {
    if (l.data < de || l.data > ate) continue;
    if (alvo && !alvo.includes(l.canalId)) continue;
    t.registros++;
    t.receita += l.receita;
    t.pedidos += l.pedidos;
    t.visitas += l.visitas;
    t.ads += l.ads;
    t.cancelado += l.cancelado;
    t.pedidosCancelados += l.pedidosCancelados;
    // Só pedido com visita registrada entra na conversão — ver periodo.ts.
    if (l.visitas > 0) t.pedidosComVisita += l.pedidos;
  }
  return t;
}

export function montarRoteiro(
  linhas: LinhaDia[],
  canais: CanalInfo[],
  de: string,
  ate: string,
  /** Ids escolhidos no seletor; vazio é todos. */
  selecao: string[] = [],
  comparacao?: { de: string; ate: string }
): Slide[] {
  // Um dia só se compara com o mesmo dia da semana anterior: sábado não se parece com sexta.
  const semanaAntes = new Date(Date.parse(`${de}T00:00:00Z`) - 7 * 86400000).toISOString().slice(0, 10);
  const ant = comparacao ?? (de === ate ? { de: semanaAntes, ate: semanaAntes } : periodoAnterior(de, ate));
  /*
   * O recorte vira a lista de contas que ele cobre. As linhas são por
   * conta; o grupo "Mercado Livre" existe só no seletor. Comparar o id do
   * grupo com o da linha zerava a apresentação inteira do canal.
   */
  const contas = contasDaSelecao(selecao, canais);
  const alvo = contas ? [...contas] : undefined;
  const a = somar(linhas, de, ate, alvo);
  const b = somar(linhas, ant.de, ant.ate, alvo);

  const escopo = selecao.length ? nomeDaSelecao(selecao, canais) : "todos os canais";

  /* ── séries ── */

  const ticket = (t: Soma) => ticketMedio(t.receita, 0, t.pedidos, 0);
  const conv = (t: Soma) => t.visitas > 0 ? (t.pedidosComVisita * 100) / t.visitas : null;
  const tacos = (t: Soma) => t.receita > 0 ? (t.ads * 100) / t.receita : null;
  const datas = [...new Set(linhas.filter(l => l.data >= de && l.data <= ate && (!alvo || alvo.includes(l.canalId))).map(l => l.data))].sort();
  const dias = datas.map(d => ({ d, v: somar(linhas, d, d, alvo) }));
  const serie = (f: (v: Soma) => number | null) => dias.flatMap(({d, v}) => {
    const valor = f(v);
    return valor === null ? [] : [{ rotulo: dm(d), valor }];
  });
  const serieReceita = serie(v => v.receita);
  const seriePedidos = serie(v => v.pedidos);

  const porCanal = new Map<string, { atual: number; antes: number }>();
  for (const l of linhas) {
    const dentro = l.data >= de && l.data <= ate;
    const fora = l.data >= ant.de && l.data <= ant.ate;
    if ((!dentro && !fora) || (alvo && !alvo.includes(l.canalId))) continue;
    const g = porCanal.get(l.canalId) ?? { atual: 0, antes: 0 };
    if (dentro) g.atual += l.receita;
    else g.antes += l.receita;
    porCanal.set(l.canalId, g);
  }
  const nomes = new Map(canais.map((c) => [c.id, c.nome]));
  const totalCanais = [...porCanal.values()].reduce((s, v) => s + Math.max(0, v.atual), 0);
  const serieCanais = [...porCanal.entries()]
    .filter(([, v]) => v.atual > 0)
    .map(([id, v]) => ({ rotulo: nomes.get(id) ?? id, valor: totalCanais ? v.atual * 100 / totalCanais : 0 }))
    .sort((x, y) => y.valor - x.valor);

  /* ── comentários derivados ── */

  // Quem mais puxou a variação de receita, em reais.
  const puxaram = [...porCanal.entries()]
    .map(([id, v]) => ({ nome: nomes.get(id) ?? id, dif: v.atual - v.antes }))
    .filter((x) => Math.abs(x.dif) > 0)
    .sort((x, y) => Math.abs(y.dif) - Math.abs(x.dif));

  const comentarioReceita = (() => {
    if (!a.receita) return "Sem receita registrada no período.";
    if (!b.receita) return `${brl(a.receita)} em ${escopo}. Sem período anterior comparável.`;
    const lider = puxaram[0];
    if (!lider || selecao.length) return `Receita ${movimento(variacao(a.receita, b.receita))} contra o período anterior.`;
    const direcao = lider.dif > 0 ? "puxada por" : "segurada por";
    return `Receita ${movimento(variacao(a.receita, b.receita))}, ${direcao} ${lider.nome} (${lider.dif > 0 ? "+" : "−"}${brl(Math.abs(lider.dif))}).`;
  })();

  const comentarioPedidos = (() => {
    if (!a.pedidos) return "Nenhum pedido no período.";
    const dR = variacao(a.receita, b.receita);
    const dP = variacao(a.pedidos, b.pedidos);
    if (!b.pedidos || !b.receita) return `${a.pedidos.toLocaleString("pt-BR")} pedidos no período; comparação indisponível.`;
    if (Math.abs(dR - dP) < 2) return `Pedidos e receita andaram juntos: ambos ${movimento(dP)}.`;
    return dR > dP
      ? `A variação da receita supera a dos pedidos; confira o valor médio por pedido.`
      : `A variação dos pedidos supera a da receita; confira o valor médio por pedido.`;
  })();

  const comentarioTicket = (() => {
    const atual = ticket(a), antes = ticket(b);
    if (atual == null) return "Sem base para calcular ticket.";
    const d = variacao(atual, antes ?? 0);
    if (!antes) return `Ticket de ${brl(atual)} no período.`;
    return `Ticket ${movimento(d)} contra o período anterior.`;
  })();

  const comentarioConversao = (() => {
    if (!a.visitas) return "Sem visitas registradas — conversão indisponível neste recorte.";
    const atual = conv(a)!, antes = conv(b);
    if (antes == null) return `${pc(atual)} de conversão nas linhas com visitas.`;
    return `Conversão: ${pc(atual)} contra ${pc(antes)} (${(atual-antes).toLocaleString("pt-BR", {maximumFractionDigits: 2})} p.p.).`;
  })();

  const comentarioCanais = (() => {
    if (!serieCanais.length) return "Sem receita por canal no período.";
    const p = serieCanais[0];
    const fatia = p.valor;
    return `${p.rotulo} responde por ${pc(fatia)} da receita do período.`;
  })();

  const comentarioAds = (() => {
    if (!a.ads) return "Sem investimento em mídia registrado no período.";
    const atual = tacos(a), antes = tacos(b);
    if (atual == null) return "Sem receita para calcular TACOS.";
    return antes != null && b.ads
      ? `TACOS: ${pc(atual)} contra ${pc(antes)}.`
      : `${pc(atual)} da receita foi para mídia.`;
  })();

  const comentarioCancelado = (() => {
    if (!a.cancelado) return "Nenhum cancelamento no período.";
    const bruta = a.receita + a.cancelado;
    const fatia = bruta ? (a.cancelado / bruta) * 100 : 0;
    return `${brl(a.cancelado)} cancelados — ${pc(fatia)} da receita bruta.`;
  })();

  const intervalo = `${dm(de)} a ${dm(ate)}`;

  return [
    {
      id: "faturamento",
      titulo: "Faturamento líquido",
      subtitulo: `${intervalo} · ${escopo} · sem cancelamentos`,
      valor: a.receita,
      formato: "money",
      delta: variacao(a.receita, b.receita),
      comparavel: b.registros > 0 && b.receita > 0 && a.registros > 0,
      disponivel: a.registros > 0,
      comentario: a.cancelado > 0
        ? `${comentarioReceita} Bruto ${brl(a.receita + a.cancelado)} − cancelados ${brl(a.cancelado)} = líquido ${brl(a.receita)}.`
        : comentarioReceita,
      tipo: "linha",
      serie: serieReceita,
    },
    {
      id: "bruto",
      titulo: "Faturamento bruto",
      subtitulo: "Tudo que foi vendido, com os cancelamentos",
      valor: a.receita + a.cancelado,
      formato: "money",
      delta: variacao(a.receita + a.cancelado, b.receita + b.cancelado),
      comparavel: b.registros > 0 && b.receita > 0 && a.registros > 0,
      disponivel: a.registros > 0,
      comentario: comentarioCancelado,
      tipo: "linha",
      serie: serie((v) => v.receita + v.cancelado),
    },
    {
      id: "pedidos",
      titulo: "Pedidos",
      subtitulo: "Sem os cancelados",
      valor: a.pedidos,
      formato: "count",
      delta: variacao(a.pedidos, b.pedidos),
      comparavel: b.pedidos > 0 && a.registros > 0,
      disponivel: a.registros > 0,
      comentario: comentarioPedidos,
      tipo: "linha",
      serie: seriePedidos,
    },
    {
      id: "ticket",
      titulo: "Ticket médio",
      subtitulo: "Líquido por pedido, sem cancelados",
      valor: ticket(a) ?? 0,
      disponivel: ticket(a) != null,
      comparavel: ticket(a) != null && (ticket(b) ?? 0) > 0,
      formato: "money",
      delta: variacao(ticket(a) ?? 0, ticket(b) ?? 0),
      comentario: comentarioTicket,
      tipo: "linha",
      serie: serie(ticket),
    },
    {
      id: "canais",
      titulo: "Participação por canal",
      subtitulo: "Do faturamento líquido, conta por conta",
      valor: serieCanais[0]?.valor ?? 0,
      formato: "pct",
      delta: 0,
      comparavel: false,
      disponivel: totalCanais > 0,
      comentario: comentarioCanais,
      tipo: "barra",
      serie: serieCanais,
    },
    {
      id: "conversao",
      titulo: "Conversão",
      subtitulo: "Visitas que viraram pedido",
      valor: conv(a) ?? 0,
      formato: "pct",
      delta: variacao(conv(a) ?? 0, conv(b) ?? 0),
      disponivel: conv(a) != null,
      comparavel: conv(a) != null && (conv(b) ?? 0) > 0,
      comentario: comentarioConversao,
      tipo: "linha",
      serie: serie(conv),
    },
    {
      id: "ads",
      titulo: "Investimento em mídia",
      subtitulo: "TACOS — mídia sobre receita total",
      valor: tacos(a) ?? 0,
      formato: "pct",
      delta: variacao(tacos(a) ?? 0, tacos(b) ?? 0),
      disponivel: tacos(a) != null && a.ads > 0,
      comparavel: a.ads > 0 && b.ads > 0 && (tacos(b) ?? 0) > 0,
      inverso: true,
      comentario: comentarioAds,
      tipo: "linha",
      serie: serie(v => v.ads > 0 ? tacos(v) : null),
    },
    {
      id: "cancelado",
      titulo: "Cancelamentos",
      subtitulo: "Receita que não se concretizou",
      valor: a.cancelado,
      formato: "money",
      delta: variacao(a.cancelado, b.cancelado),
      disponivel: a.registros > 0,
      comparavel: b.cancelado > 0 && a.registros > 0,
      inverso: true,
      comentario: comentarioCancelado,
      tipo: "linha",
      serie: serie(v => v.cancelado),
    },
  ];
}

"use client";

import decisaoCss from "@/components/analise/decision-workspace.module.css";
import { HeroMetric } from "@/components/ui/workspace";

import { SelectRecorte } from "@/components/ui/select-recorte";
import * as React from "react";
import { useNavegacaoSuave, BarraCarregando } from "@/components/ui/navegacao-suave";
import { PageHeader, PageBody } from "@/components/layout/app-shell";
import { BarraFiltros, Filtro } from "@/components/layout/barra-filtros";
import { Button, Panel, PanelHeader, Delta, Badge } from "@/components/ui/primitives";
import { Select, Segmented } from "@/components/ui/controls";
import { PainelExclusoes } from "@/components/ui/exclusoes";
import { SERIES, AXIS, GRID, ChartTooltip, Legend } from "@/components/ui/chart";
import {
  COLUNAS_INICIAIS,
  type Periodo,
  type PeriodoId,
} from "@/mock/diario";
import type { DadosDiario } from "@/lib/dados/diario";
import { money, moneyShort, count, pct } from "@/lib/format";
import { ticketMedio, pedidosValidos } from "@/lib/ticket";
import { cn } from "@/lib/utils";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Check, RotateCcw } from "lucide-react";

/* ══ Agregação ═══════════════════════════════════════════════ */

type Resumo = {
  dias: number;
  receita: number;
  receitaLiquida: number;
  pedidos: number;
  /** Pedidos menos cancelados. É o divisor do ticket. */
  pedidosValidos: number;
  ticket: number;
  visitas: number;
  conversao: number;
  ads: number;
  tacos: number;
  cancelado: number;
  pctCancel: number;
};

function resumir(p: Periodo): Resumo {
  const s = p.dias.reduce(
    (a, d) => ({
      receita: a.receita + d.receita,
      pedidos: a.pedidos + d.pedidos,
      visitas: a.visitas + d.visitas,
      pedComVisita: a.pedComVisita + (d.pedidosComVisita ?? 0),
      ads: a.ads + d.ads,
      cancelado: a.cancelado + d.cancelado,
      pedidosCancelados: a.pedidosCancelados + d.pedidosCancelados,
    }),
    { receita: 0, pedidos: 0, visitas: 0, pedComVisita: 0, ads: 0, cancelado: 0, pedidosCancelados: 0 }
  );

  return {
    dias: p.dias.length,
    receita: s.receita,
    receitaLiquida: s.receita - s.cancelado,
    pedidos: s.pedidos,
    pedidosValidos: pedidosValidos(s.pedidos, s.pedidosCancelados),
    ticket: ticketMedio(s.receita, s.cancelado, s.pedidos, s.pedidosCancelados) ?? 0,
    visitas: s.visitas,
    conversao: s.visitas ? (s.pedComVisita / s.visitas) * 100 : 0,
    ads: s.ads,
    tacos: s.receita - s.cancelado > 0 ? (s.ads / (s.receita - s.cancelado)) * 100 : 0,
    cancelado: s.cancelado,
    pctCancel: s.receita ? (s.cancelado / s.receita) * 100 : 0,
  };
}

/* ══ Definição das linhas ════════════════════════════════════ */

type Metrica = {
  tipo: "metrica";
  id: string;
  nome: string;
  valor: (r: Resumo) => number;
  fmt: (v: number) => string;
  /** "soma" muda com a base por dia; "razao" é sempre a média ponderada. */
  escala: "soma" | "razao";
  melhor: "maior" | "menor" | "nenhum";
  /** true quando cair é bom. */
  inverso?: boolean;
};

type Linha = Metrica | { tipo: "grupo"; id: string; nome: string };

const LINHAS: Linha[] = [
  { tipo: "grupo", id: "g1", nome: "Resultado" },
  {
    tipo: "metrica",
    id: "receita",
    nome: "Receita bruta",
    valor: (r) => r.receita,
    fmt: money,
    escala: "soma",
    melhor: "maior",
  },
  {
    tipo: "metrica",
    id: "receitaLiquida",
    nome: "Receita líquida",
    valor: (r) => r.receitaLiquida,
    fmt: money,
    escala: "soma",
    melhor: "maior",
  },
  {
    tipo: "metrica",
    id: "pedidos",
    nome: "Pedidos com cancelados",
    valor: (r) => r.pedidos,
    fmt: count,
    escala: "soma",
    melhor: "maior",
  },
  {
    tipo: "metrica",
    id: "pedidosValidos",
    nome: "Pedidos válidos",
    valor: (r) => r.pedidosValidos,
    fmt: count,
    escala: "soma",
    melhor: "maior",
  },
  {
    // Receita líquida ÷ pedidos válidos — as duas linhas logo acima.
    // Deixar o par visível é o que permite conferir o ticket contra o ERP
    // sem abrir o código.
    tipo: "metrica",
    id: "ticket",
    nome: "Ticket médio",
    valor: (r) => r.ticket,
    fmt: money,
    escala: "razao",
    melhor: "maior",
  },
  { tipo: "grupo", id: "g2", nome: "Tráfego e eficiência" },
  {
    tipo: "metrica",
    id: "visitas",
    nome: "Visitas",
    valor: (r) => r.visitas,
    fmt: count,
    escala: "soma",
    melhor: "maior",
  },
  {
    tipo: "metrica",
    id: "conversao",
    nome: "Conversão",
    valor: (r) => r.conversao,
    fmt: (v) => pct(v, 2),
    escala: "razao",
    melhor: "maior",
  },
  {
    tipo: "metrica",
    id: "ads",
    nome: "Investimento em ADS",
    valor: (r) => r.ads,
    fmt: money,
    escala: "soma",
    melhor: "nenhum",
    inverso: true,
  },
  {
    tipo: "metrica",
    id: "tacos",
    nome: "TACOS",
    valor: (r) => r.tacos,
    fmt: (v) => pct(v, 1),
    escala: "razao",
    melhor: "menor",
    inverso: true,
  },
  { tipo: "grupo", id: "g3", nome: "Cancelamento" },
  {
    tipo: "metrica",
    id: "cancelado",
    nome: "Cancelamento (R$)",
    valor: (r) => r.cancelado,
    fmt: money,
    escala: "soma",
    melhor: "menor",
    inverso: true,
  },
  {
    tipo: "metrica",
    id: "pctCancel",
    nome: "Cancelamento (%)",
    valor: (r) => r.pctCancel,
    fmt: (v) => pct(v, 1),
    escala: "razao",
    melhor: "menor",
    inverso: true,
  },
];

/* ══ Opções de tela ══════════════════════════════════════════ */

const BASES = [
  { value: "total", label: "Total do período" },
  { value: "dia", label: "Média por dia" },
] as const;
type Base = (typeof BASES)[number]["value"];

const METRICAS_GRAFICO = [
  { value: "receita", label: "Receita" },
  { value: "pedidos", label: "Pedidos" },
  { value: "visitas", label: "Visitas" },
] as const;
type MetricaGrafico = (typeof METRICAS_GRAFICO)[number]["value"];

/** yyyy-mm-dd → dd/mm, sem passar por fuso. */
function brData(iso: string) {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

const ROTULOS_COLUNA = ["Coluna 1", "Coluna 2", "Coluna 3", "Coluna 4"];

/* ══ Tela ════════════════════════════════════════════════════ */

export default function ComparativoDiario({
  dados,
  canalAtual,
  colunasIniciais = COLUNAS_INICIAIS,
}: {
  dados: DadosDiario;
  canalAtual: string;
  colunasIniciais?: (PeriodoId | "")[];
}) {
  /* A navegação entra numa transição: a tela antiga fica visível e
     interativa enquanto a nova carrega, em vez de congelar inteira. */
  const { navegar: navegarSuave, carregando: atualizando } = useNavegacaoSuave();

  function trocarCanal(id: string) {
    const url = id ? `/vendas/diario?canal=${encodeURIComponent(id)}` : "/vendas/diario";
    navegarSuave(url);
  }

  const PERIODOS = dados.periodos;

  /**
   * Resolve um id de período — preset ou intervalo do calendário.
   *
   * O intervalo livre é montado aqui, fatiando os dias que o servidor já
   * mandou. Sem isso cada troca de data pediria uma consulta nova, e a
   * comparação de quatro colunas seria quatro idas ao banco a cada clique.
   */
  const resolverPeriodo = React.useCallback(
    (id: PeriodoId | ""): Periodo | null => {
      if (!id) return null;
      if (!id.startsWith("livre:")) {
        return PERIODOS.find((p) => p.id === id) ?? null;
      }
      const [, de, ate] = id.split(":");
      if (!de || !ate || de > ate) return null;
      const dias = dados.dias.filter((d) => d.data != null && d.data >= de && d.data <= ate);
      // Sem dia nenhum no intervalo a coluna ficaria com zero em tudo, o
      // que se lê como "vendeu nada" em vez de "não há dado no período".
      if (!dias.length) return null;
      return {
        id,
        rotulo: de === ate ? brData(de) : `${brData(de)} — ${brData(ate)}`,
        intervalo: de === ate ? brData(de) : `${brData(de)} — ${brData(ate)}`,
        dias,
      };
    },
    [PERIODOS, dados.dias]
  );

  const [rascunho, setRascunho] =
    React.useState<(PeriodoId | "")[]>(colunasIniciais);
  const [aplicado, setAplicado] =
    React.useState<(PeriodoId | "")[]>(colunasIniciais);
  const [base, setBase] = React.useState<Base>("total");
  const [metricaGrafico, setMetricaGrafico] =
    React.useState<MetricaGrafico>("receita");

  const pendente = rascunho.some((v, i) => v !== aplicado[i]);

  /** As datas de uma coluna em modo calendário, ou null se for preset. */
  const livreDe = React.useCallback((id: PeriodoId | "") => {
    if (!id || !id.startsWith("livre:")) return null;
    const [, de, ate] = id.split(":");
    return { de, ate };
  }, []);

  function trocarLivre(i: number, de: string, ate: string) {
    // O fim nunca fica antes do início: em vez de recusar a digitação, o
    // que trava o campo, arrasta o outro extremo junto.
    const fim = ate < de ? de : ate;
    setRascunho((r) =>
      r.map((v, j) => (j === i ? (`livre:${de}:${fim}` as PeriodoId) : v))
    );
  }

  /* colunas ativas — a cor acompanha a posição, não o período */
  const colunas = React.useMemo(
    () =>
      aplicado
        .map((id, i) => ({ id, slot: i }))
        .filter((c): c is { id: PeriodoId; slot: number } => c.id !== "")
        .map((c) => {
          const periodo = resolverPeriodo(c.id);
          return periodo
            ? {
                slot: c.slot,
                periodo,
                resumo: resumir(periodo),
                cor: SERIES[c.slot],
              }
            : null;
        })
        .filter((c): c is NonNullable<typeof c> => c !== null),
    [aplicado, resolverPeriodo]
  );

  /** Valor exibido, já ajustado pela base escolhida. */
  const exibido = React.useCallback(
    (m: Metrica, r: Resumo) => {
      const v = m.valor(r);
      return m.escala === "soma" && base === "dia" ? v / r.dias : v;
    },
    [base]
  );

  /** Índice da coluna vencedora de cada métrica. */
  const vencedor = React.useMemo(() => {
    const mapa: Record<string, number> = {};
    for (const l of LINHAS) {
      if (l.tipo !== "metrica" || l.melhor === "nenhum" || colunas.length < 2)
        continue;
      let melhorIdx = 0;
      for (let i = 1; i < colunas.length; i++) {
        const atual = exibido(l, colunas[i].resumo);
        const ref = exibido(l, colunas[melhorIdx].resumo);
        if (l.melhor === "maior" ? atual > ref : atual < ref) melhorIdx = i;
      }
      mapa[l.id] = melhorIdx;
    }
    return mapa;
  }, [colunas, exibido]);

  /* série dia a dia sobreposta */
  const maxDias = colunas.reduce(
    (m, c) => Math.max(m, c.periodo.dias.length),
    0
  );

  const serie = React.useMemo(
    () =>
      Array.from({ length: maxDias }, (_, i) => {
        const linha: Record<string, number | null> = { dia: i + 1 };
        colunas.forEach((c, idx) => {
          const d = c.periodo.dias[i];
          linha[`c${idx}`] = !d ? null : metricaGrafico === "receita" ? d.receita - d.cancelado : metricaGrafico === "pedidos" ? pedidosValidos(d.pedidos, d.pedidosCancelados) : d.visitas;
        });
        return linha;
      }),
    [colunas, maxDias, metricaGrafico]
  );

  const fmtGrafico =
    metricaGrafico === "receita" ? (v: number) => money(v) : (v: number) => count(v);
  const fmtEixo =
    metricaGrafico === "receita"
      ? (v: number) => moneyShort(v)
      : (v: number) => count(v);

  const metricas = LINHAS.filter((l): l is Metrica => l.tipo === "metrica");

  return (
    <>
      <PageHeader
        title="Comparar período"
        breadcrumb="Vendas"
        help="Até 4 períodos lado a lado, métrica por métrica"
        actions={
          <Segmented
            options={BASES}
            value={base}
            onChange={setBase}
            className="max-md:hidden"
          />
        }
        filters={
          <BarraFiltros>
            <Filtro rotulo="Canais" composto>
              <SelectRecorte
                grupos={dados.opcoes}
                valor={canalAtual}
                onChange={trocarCanal}
                className="w-[240px]"
              />
            </Filtro>
          </BarraFiltros>
        }
      />

      <BarraCarregando ativo={atualizando} />
      <PageBody className={decisaoCss.workspace}>
        <div className="mb-3">
          <PainelExclusoes
            exclusoes={dados.exclusoes}
            canais={dados.canais}
            removidas={dados.removidas}
          />
        </div>

        {/* ── seleção de períodos ───────────────────────────── */}
        <div className="decision-metric-strip">
          {ROTULOS_COLUNA.map((rotulo, i) => {
            const valor = rascunho[i];
            const livre = livreDe(valor);
            const periodo = resolverPeriodo(valor);
            return (
              <Panel key={rotulo} className="!rounded-none !border-0 px-4 py-4 min-w-0">
                <div className="flex items-center gap-1.5 mb-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                    style={{ background: SERIES[i] }}
                  />
                  <span className="label truncate">{rotulo}</span>
                  {i === 0 && (
                    <span className="text-[12px] text-ink-3 ml-auto shrink-0">
                      base
                    </span>
                  )}
                </div>
                <Select
                  aria-label={rotulo}
                  className="h-11 md:h-8"
                  value={livre ? "livre" : valor}
                  onChange={(e) => {
                    const v = e.target.value;
                    // Ao escolher "Escolher no calendário", começa no
                    // último dia com dado — um intervalo vazio deixaria a
                    // coluna sem período e a tela sem explicar por quê.
                    const novo =
                      v === "livre"
                        ? (`livre:${dados.ultimaData}:${dados.ultimaData}` as PeriodoId)
                        : (v as PeriodoId | "");
                    setRascunho((r) => r.map((x, j) => (j === i ? novo : x)));
                  }}
                >
                  {i > 0 && <option value="">Nenhum</option>}
                  {PERIODOS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.rotulo}
                    </option>
                  ))}
                  <option value="livre">Escolher no calendário…</option>
                </Select>

                {livre ? (
                  <div className="flex items-center gap-1 mt-1.5">
                    <input
                      type="date"
                      aria-label={`${rotulo}: data inicial`}
                      value={livre.de}
                      min={dados.primeiraData ?? undefined}
                      max={dados.ultimaData ?? undefined}
                      onChange={(e) => trocarLivre(i, e.target.value, livre.ate)}
                      className="num h-8 px-1.5 rounded-r1 border border-line bg-panel text-[12px] text-ink w-full min-w-0"
                    />
                    <span className="text-[12px] text-ink-3 shrink-0">a</span>
                    <input
                      type="date"
                      aria-label={`${rotulo}: data final`}
                      value={livre.ate}
                      min={livre.de}
                      max={dados.ultimaData ?? undefined}
                      onChange={(e) => trocarLivre(i, livre.de, e.target.value)}
                      className="num h-8 px-1.5 rounded-r1 border border-line bg-panel text-[12px] text-ink w-full min-w-0"
                    />
                  </div>
                ) : (
                  <p className="num text-[12px] text-ink-3 mt-1.5 truncate">
                    {periodo ? periodo.intervalo : "—"}
                  </p>
                )}
                {livre && !periodo && (
                  <p className="text-[12px] text-down mt-1">
                    Sem dado nesse intervalo.
                  </p>
                )}
              </Panel>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <Segmented
            options={BASES}
            value={base}
            onChange={setBase}
            className="md:hidden"
          />
          <div className="flex-1" />
          {pendente && (
            <Button
              className="max-md:h-11"
              onClick={() => setRascunho(aplicado)}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Desfazer
            </Button>
          )}
          <Button
            variant="primary"
            className="max-md:h-11 max-md:flex-1"
            disabled={!pendente}
            onClick={() => setAplicado(rascunho)}
          >
            <Check className="w-3.5 h-3.5" />
            Aplicar
          </Button>
        </div>

        <div className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-4">{colunas.map((c,i)=><HeroMetric key={c.slot} label={`${c.periodo.rotulo}${i===0 ? " · base" : ""}`} value={money(base === "dia" ? c.resumo.receitaLiquida / c.resumo.dias : c.resumo.receitaLiquida)} hint={`${c.periodo.intervalo} · receita líquida${base === "dia" ? " por dia" : ""}`} />)}</div>
        {/* ── tabela comparativa ────────────────────────────── */}
        <Panel className="overflow-hidden">
          <PanelHeader
            title="Comparativo de métricas"
            hint={
              base === "dia"
                ? "média por dia · variação contra a coluna 1"
                : "total do período · variação contra a coluna 1"
            }
            action={
              colunas.length > 1 ? (
                <Badge tone="brand">
                  <span className="hidden sm:inline">melhor da linha</span>
                  <span className="sm:hidden">melhor</span>
                </Badge>
              ) : undefined
            }
          />

          {/* desktop */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="bg-panel-2">
                  <th className="sticky left-0 z-10 bg-panel-2 border-b border-r border-line h-12 px-3 text-left text-[12px] font-semibold uppercase tracking-[0.04em] text-ink-3 whitespace-nowrap">
                    Métrica
                  </th>
                  {colunas.map((c, i) => (
                    <th
                      key={c.slot}
                      className="border-b border-line h-12 px-3 text-right align-middle whitespace-nowrap"
                      style={{ width: `${72 / colunas.length}%` }}
                    >
                      <span className="flex items-center justify-end gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                          style={{ background: c.cor }}
                        />
                        <span className="flex flex-col items-end min-w-0">
                          <span className="text-[12px] font-semibold text-ink truncate">
                            {c.periodo.rotulo}
                          </span>
                          <span className="num text-[12px] font-normal text-ink-3 truncate">
                            {c.periodo.intervalo}
                            {i === 0 ? " · base" : ""}
                          </span>
                        </span>
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {LINHAS.map((l) => {
                  if (l.tipo === "grupo") {
                    return (
                      <tr key={l.id} className="bg-panel-3">
                        <td
                          colSpan={colunas.length + 1}
                          className="h-7 px-3 label border-b border-line"
                        >
                          {l.nome}
                        </td>
                      </tr>
                    );
                  }
                  const venc = vencedor[l.id];
                  const referencia = colunas.length
                    ? exibido(l, colunas[0].resumo)
                    : 0;
                  return (
                    <tr key={l.id} className="border-b border-line last:border-0">
                      <td
                        className="sticky left-0 z-10 bg-panel border-r border-line px-3 text-ink whitespace-nowrap"
                        style={{ height: "var(--row)" }}
                      >
                        {l.nome}
                      </td>
                      {colunas.map((c, i) => {
                        const v = exibido(l, c.resumo);
                        const variacao =
                          i > 0 && referencia !== 0
                            ? ((v - referencia) / Math.abs(referencia)) * 100
                            : null;
                        const destaque = venc === i;
                        return (
                          <td
                            key={c.slot}
                            className={cn(
                              "px-3 text-right",
                              destaque && "bg-brand-wash"
                            )}
                            style={{ height: "var(--row)" }}
                          >
                            <span className="flex items-baseline justify-end gap-2">
                              <span
                                className={cn(
                                  "num whitespace-nowrap",
                                  destaque
                                    ? "text-brand font-semibold"
                                    : "text-ink"
                                )}
                              >
                                {l.fmt(v)}
                              </span>
                              {variacao !== null && (
                                <Delta value={variacao} inverse={l.inverso} />
                              )}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* mobile — um cartão por métrica */}
          <div className="md:hidden divide-y divide-line">
            {LINHAS.map((l) => {
              if (l.tipo === "grupo") {
                return (
                  <div key={l.id} className="bg-panel-3 px-4 h-7 flex items-center">
                    <span className="label">{l.nome}</span>
                  </div>
                );
              }
              const venc = vencedor[l.id];
              const referencia = colunas.length ? exibido(l, colunas[0].resumo) : 0;
              return (
                <div key={l.id} className="px-4 py-3">
                  <p className="text-[13px] font-semibold text-ink">{l.nome}</p>
                  <div className="mt-2 flex flex-col gap-0.5">
                    {colunas.map((c, i) => {
                      const v = exibido(l, c.resumo);
                      const variacao =
                        i > 0 && referencia !== 0
                          ? ((v - referencia) / Math.abs(referencia)) * 100
                          : null;
                      const destaque = venc === i;
                      return (
                        <div
                          key={c.slot}
                          className={cn(
                            "flex items-center justify-between gap-3 min-h-8 px-1.5 -mx-1.5 rounded-r1",
                            destaque && "bg-brand-wash"
                          )}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-2 h-2 rounded-[2px] shrink-0"
                              style={{ background: c.cor }}
                            />
                            <span className="text-[12px] text-ink-2 truncate">
                              {c.periodo.rotulo}
                            </span>
                          </span>
                          <span className="flex items-baseline gap-2 shrink-0">
                            <span
                              className={cn(
                                "num text-[13px]",
                                destaque ? "text-brand font-semibold" : "text-ink"
                              )}
                            >
                              {l.fmt(v)}
                            </span>
                            {variacao !== null && (
                              <Delta value={variacao} inverse={l.inverso} />
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>

        {/* ── sobreposição dia a dia ────────────────────────── */}
        <Panel className="overflow-hidden">
          <PanelHeader
            title="Evolução dia a dia"
            hint="dia 1 = primeiro dia de cada período"
            action={
              <Segmented
                options={METRICAS_GRAFICO}
                value={metricaGrafico}
                onChange={setMetricaGrafico}
              />
            }
          />
          <div className="px-2 pt-4 pb-3">
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={serie}
                  margin={{ top: 4, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid {...GRID} />
                  <XAxis
                    dataKey="dia"
                    {...AXIS}
                    interval="preserveStartEnd"
                    minTickGap={12}
                  />
                  <YAxis
                    {...AXIS}
                    width={metricaGrafico === "receita" ? 56 : 46}
                    tickFormatter={fmtEixo}
                  />
                  <Tooltip
                    cursor={{ stroke: "var(--line-2)", strokeWidth: 1 }}
                    labelFormatter={(l) =>
                      typeof l === "number" ? `Dia ${l}` : l
                    }
                    content={<ChartTooltip formatter={fmtGrafico} />}
                  />
                  {colunas.map((c, idx) => (
                    <Line
                      key={c.slot}
                      type="monotone"
                      dataKey={`c${idx}`}
                      name={c.periodo.rotulo}
                      stroke={c.cor}
                      strokeWidth={1.75}
                      dot={
                        c.periodo.dias.length === 1
                          ? { r: 3, fill: c.cor, stroke: c.cor }
                          : false
                      }
                      activeDot={{ r: 3 }}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
            <Legend
              className="px-2 pt-3"
              items={colunas.map((c) => ({
                label: `${c.periodo.rotulo} · ${c.periodo.intervalo}`,
                color: c.cor,
              }))}
            />
          </div>
        </Panel>

        {/* ── leitura rápida ───────────────────────────────── */}
        {colunas.length > 1 && (
          <Panel className="overflow-hidden">
            <PanelHeader title="Leitura rápida" hint="contra a coluna 1" />
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-px bg-line">
              {metricas.slice(0, 6).map((m) => {
                const ref = exibido(m, colunas[0].resumo);
                const alvo = exibido(m, colunas[1].resumo);
                const variacao = ref !== 0 ? ((alvo - ref) / Math.abs(ref)) * 100 : 0;
                return (
                  <div key={m.id} className="bg-panel px-4 py-3">
                    <p className="label truncate">{m.nome}</p>
                    <div className="mt-1.5 flex items-end justify-between gap-3">
                      <span className="num text-[17px] font-semibold text-ink leading-none truncate">
                        {m.fmt(alvo)}
                      </span>
                      <Delta value={variacao} inverse={m.inverso} />
                    </div>
                    <p className="text-[12px] text-ink-3 mt-1.5 truncate">
                      {colunas[1].periodo.rotulo} vs. {colunas[0].periodo.rotulo}
                    </p>
                  </div>
                );
              })}
            </div>
          </Panel>
        )}
      </PageBody>
    </>
  );
}

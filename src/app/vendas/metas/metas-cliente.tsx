"use client";
import { gerizoFetch } from "@/lib/demo/runtime";


import decisaoCss from "@/components/analise/decision-workspace.module.css";
import { HeroMetric, WorkflowSteps } from "@/components/ui/workspace";

import * as React from "react";
import { useNavegacaoSuave, BarraCarregando } from "@/components/ui/navegacao-suave";
import { useGerizoRouter as useRouter } from "@/lib/demo/runtime";
import { PageHeader, PageBody } from "@/components/layout/app-shell";
import { Disclosure } from "@/components/ui/disclosure";
import { Panel, Button, Badge } from "@/components/ui/primitives";
import { Input, Select, Field, Checkbox } from "@/components/ui/controls";
import { money, moneyShort, pct, count } from "@/lib/format";
import {
  Target, Loader2, AlertCircle, Check, Lock, Unlock,
} from "lucide-react";
import { ratearCanais } from "@/lib/dados/ratear-meta";
import type { DadosPlanejamento } from "@/lib/dados/metas-planejamento";

/**
 * Metas: um número, e o sistema distribui.
 *
 * ── O que se digita ──
 *
 * A meta do mês e quais canais participam. Só isso. O peso de cada canal
 * vem da receita líquida dos últimos 90 dias, e o alvo de cada dia sai do
 * padrão de dia da semana do próprio histórico.
 *
 * Pedir a meta canal por canal seria pedir para a pessoa refazer de
 * cabeça a conta que o histórico já responde melhor.
 *
 * ── A prévia é local ──
 *
 * A divisão por canal é recalculada no navegador enquanto se digita, com
 * a mesma função que o servidor usa na hora de gravar. Ver a fatia mudar
 * ao marcar um canal é o que torna a escolha compreensível — esperar uma
 * ida ao servidor a cada clique tornaria a tela inutilizável.
 *
 * ── Dia fixado ──
 *
 * O cadeado prende o valor daquele dia. O rateio soma os fixados, tira do
 * total do canal e divide o resto entre os demais — o mês continua
 * fechando, e o ajuste sobrevive ao próximo recálculo.
 */

const MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];
const DOW = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function ler(s: string): number {
  const limpo = s.trim().replace(/[R$\s]/g, "");
  if (!limpo) return 0;
  const v = parseFloat(
    limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo
  );
  return Number.isFinite(v) && v >= 0 ? v : 0;
}

export default function PlanejarMetas({ dados }: { dados: DadosPlanejamento }) {
  /* A navegação entra numa transição: a tela antiga fica visível e
     interativa enquanto a nova carrega, em vez de congelar inteira. */
  const { navegar: navegarSuave, carregando: atualizando } = useNavegacaoSuave();
  /* `router.refresh()` continua sendo do router: recarregar o dado do
     servidor depois de gravar é outra coisa que navegar. */
  const router = useRouter();
  const { ano, mes, canais, dias, janela } = dados;

  const [total, setTotal] = React.useState(
    dados.metaTotal > 0 ? String(dados.metaTotal).replace(".", ",") : ""
  );
  const [selecionados, setSelecionados] = React.useState<string[]>(
    canais.filter((c) => c.selecionado).map((c) => c.id)
  );
  const [salvando, setSalvando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  const [aviso, setAviso] = React.useState<string | null>(null);
  const [salvo, setSalvo] = React.useState(false);

  /**
   * Metas cravadas à mão, por canal. A chave é o id; o valor é o TEXTO do
   * campo, não o número — para não reformatar o que a pessoa está digitando
   * a cada tecla.
   *
   * Só vive na sessão. O que é gravado é o valor resultante; reabrindo a
   * tela, ela mostra as metas salvas, e cravar de novo é digitar de novo.
   */
  const [fixos, setFixos] = React.useState<Record<string, string>>({});

  /** Crava a meta de um canal no valor que o rateio acabou de dar. */
  function cravar(id: string, valor: number) {
    setFixos((x) => ({ ...x, [id]: String(valor).replace(".", ",") }));
    setSalvo(false);
  }

  /** Devolve o canal ao rateio automático. */
  function soltar(id: string) {
    setFixos((x) => {
      const { [id]: _, ...resto } = x;
      return resto;
    });
    setSalvo(false);
  }

  const valorTotal = ler(total);

  /* A mesma função do servidor, rodando aqui para a prévia. */
  const rateio = React.useMemo(() => {
    const pesos = selecionados.map((id) => ({
      canalId: id,
      peso: canais.find((c) => c.id === id)?.peso ?? 0,
      // Campo em branco não conta como zero: conta como "ainda não
      // digitei", e o canal segue no rateio até ter um número.
      fixo: fixos[id] != null && fixos[id].trim() !== "" ? ler(fixos[id]) : undefined,
    }));
    return ratearCanais(valorTotal, pesos);
  }, [valorTotal, selecionados, canais, fixos]);

  const fatias = React.useMemo(
    () => new Map(rateio.fatias.map((f) => [f.canalId, f])),
    [rateio]
  );

  async function salvar() {
    setSalvando(true);
    setErro(null);
    setAviso(null);
    try {
      const r = await gerizoFetch("/api/metas", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ano,
          mes,
          total: valorTotal,
          canais: selecionados,
          fixos: Object.fromEntries(
            Object.entries(fixos)
              .filter(([id, v]) => selecionados.includes(id) && v.trim() !== "")
              .map(([id, v]) => [id, ler(v)])
          ),
        }),
      });
      const corpo = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErro(corpo.erro ?? `Falha ao gravar (HTTP ${r.status})`);
        return;
      }
      setAviso(corpo.aviso ?? null);
      setSalvo(true);
      router.refresh();
    } catch {
      setErro("Sem conexão — nada foi gravado.");
    } finally {
      setSalvando(false);
    }
  }

  /* ── Ajuste de um dia ── */

  const [editandoDia, setEditandoDia] = React.useState<string | null>(null);
  const [valorDia, setValorDia] = React.useState("");

  async function gravarDia(data: string, manual: boolean) {
    // Um dia só pode ser fixado num canal por vez; com mais de um canal
    // selecionado a tela pergunta em qual. Com um só, não há o que
    // perguntar.
    if (selecionados.length !== 1) {
      setErro(
        "Para fixar um dia, filtre para um canal só — a meta do dia é por canal, e dividir um valor entre canais aqui seria adivinhação."
      );
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      const r = await gerizoFetch("/api/metas/dia", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          canalId: selecionados[0],
          data,
          valor: ler(valorDia),
          manual,
        }),
      });
      const corpo = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErro(corpo.erro ?? `Falha ao gravar (HTTP ${r.status})`);
        return;
      }
      setAviso(corpo.aviso ?? null);
      setEditandoDia(null);
      router.refresh();
    } catch {
      setErro("Sem conexão — nada foi gravado.");
    } finally {
      setSalvando(false);
    }
  }

  // Depois de redistribuir, os dias passados guardam a meta antiga e os
  // futuros recebem o atraso: somar dias contava o atraso duas vezes.
  // A meta do mês é a gravada; até aqui = ela − o que os futuros carregam.
  const metaDoMes = dados.metaTotal || dias.reduce((s, d) => s + d.meta, 0);
  const realizado = dias.reduce((s, d) => s + (d.realizado ?? 0), 0);
  const decorridos = dias.filter((d) => d.realizado != null);
  const metaAteAgora = decorridos.length
    ? Math.max(0, metaDoMes - dias.filter((d) => d.realizado == null).reduce((s, d) => s + d.meta, 0))
    : 0;

  const th = "px-2.5 py-2 text-[12px] font-semibold text-ink-3 whitespace-nowrap";
  const td = "px-2.5 py-1.5 border-b border-line";

  return (
    <>
      <PageHeader
        title="Metas"
        breadcrumb="Vendas"
      />

      <BarraCarregando ativo={atualizando} />
      <PageBody className={decisaoCss.workspace}>
        <WorkflowSteps steps={["Definir meta", "Distribuir por canal", "Ajustar por dia"]} current={salvo ? 2 : valorTotal > 0 ? 1 : 0} />
        {erro && (
          <Panel className="px-4 py-3 mb-3 flex items-start gap-2.5 border-down/30">
            <AlertCircle className="w-4 h-4 text-down shrink-0 mt-0.5" />
            <p className="text-[13px] text-ink-2">{erro}</p>
          </Panel>
        )}
        {aviso && (
          <Panel className="px-4 py-3 mb-3 flex items-start gap-2.5 border-warn/30">
            <AlertCircle className="w-4 h-4 text-warn shrink-0 mt-0.5" />
            <p className="text-[13px] text-ink-2">{aviso}</p>
          </Panel>
        )}

        <HeroMetric label="Meta do mês" value={valorTotal > 0 ? money(valorTotal) : "—"} hint={`${MESES[mes - 1]} de ${ano} · receita líquida`} />
        {/* ── Definir ── */}
        <Panel className="p-4">
          <div className="flex items-end gap-3 flex-wrap">
            <Field label="Mês">
              <Select
                value={String(mes)}
                onChange={(e) =>
                  navegarSuave(`/vendas/metas?ano=${ano}&mes=${e.target.value}`)
                }
              >
                {MESES.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Ano">
              <Select
                value={String(ano)}
                onChange={(e) =>
                  navegarSuave(`/vendas/metas?ano=${e.target.value}&mes=${mes}`)
                }
              >
                {[ano - 1, ano, ano + 1].map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Meta do mês" hint="receita líquida">
              <Input
                inputMode="decimal"
                placeholder="0,00"
                value={total}
                onChange={(e) => {
                  setTotal(e.target.value);
                  setSalvo(false);
                }}
                className="w-40"
              />
            </Field>
            <Button
              variant="primary"
              disabled={salvando || valorTotal <= 0 || !selecionados.length}
              onClick={salvar}
            >
              {salvando ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Distribuindo
                </>
              ) : salvo ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Distribuída
                </>
              ) : (
                <>
                  <Target className="w-3.5 h-3.5" />
                  Distribuir meta
                </>
              )}
            </Button>
          </div>

          <p className="text-[12px] text-ink-3 mt-3 leading-relaxed max-w-2xl">
            Peso de cada canal: receita líquida de{" "}
            <span className="num">{janela.inicio.split("-").reverse().join("/")}</span> a{" "}
            <span className="num">{janela.fim.split("-").reverse().join("/")}</span>. Alvo de cada dia: o padrão do dia da
            semana no mesmo período.
          </p>
        </Panel>

        {/* ── Canais ── */}
        <Panel className="overflow-hidden">
          <div className="px-4 py-2.5 border-b border-line flex items-center gap-2">
            <p className="text-[13px] font-semibold text-ink">
              Canais na meta
            </p>
            <span className="num text-[12px] text-ink-3">
              {count(selecionados.length)} de {count(canais.length)}
            </span>
            <span className="ml-auto text-[12px] text-ink-3 hidden sm:block">
              O cadeado crava a meta de um canal; o resto se redivide sozinho.
            </span>
          </div>

          {/*
            O estado do rateio, quando há algo cravado. Sem esta linha, a
            pessoa crava três canais e não sabe quanto sobrou para os
            outros — e a única forma de descobrir é somar a coluna com o
            olho.
          */}
          {rateio.fixado > 0 && (
            <div
              className={
                "px-4 py-2 border-b border-line flex items-baseline gap-x-5 gap-y-1 flex-wrap text-[12px] " +
                (rateio.estourou ? "bg-down-wash" : "bg-panel-2")
              }
            >
              {rateio.estourou ? (
                <p className="text-ink-2">
                  <span className="font-semibold text-down">
                    Os canais cravados já passam da meta do mês.
                  </span>{" "}
                  Somam{" "}
                  <span className="num font-semibold">{money(rateio.fixado)}</span>{" "}
                  contra uma meta de{" "}
                  <span className="num">{money(valorTotal)}</span>. Os demais
                  ficaram em zero — aumente a meta ou solte algum cadeado.
                </p>
              ) : (
                <>
                  <span className="text-ink-2">
                    Cravado à mão{" "}
                    <span className="num font-semibold text-ink">
                      {money(rateio.fixado)}
                    </span>
                  </span>
                  <span className="text-ink-2">
                    Rateado pelos outros{" "}
                    <span className="num font-semibold text-ink">
                      {money(rateio.distribuido)}
                    </span>
                  </span>
                  <span className="text-ink-3">
                    a sazonalidade dos 90 dias continua valendo para quem não
                    está cravado
                  </span>
                </>
              )}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[640px]">
              <thead className="bg-panel-2">
                <tr>
                  <th className={`${th} text-left w-[44px]`} />
                  <th className={`${th} text-left`}>Canal</th>
                  <th className={`${th} text-right`}>Receita 90 dias</th>
                  <th className={`${th} text-right`}>Peso</th>
                  <th className={`${th} text-right`}>Meta do canal</th>
                  <th className={`${th} text-right`}>Pedidos-alvo</th>
                </tr>
              </thead>
              <tbody>
                {canais.map((c) => {
                  const marcado = selecionados.includes(c.id);
                  const f = fatias.get(c.id);
                  const cravado = fixos[c.id] != null;
                  // Pedidos-alvo é derivado do ticket recente: não é uma
                  // segunda meta a bater, é a tradução da mesma meta em
                  // volume, que é como a operação pensa no dia a dia.
                  const pedidosAlvo =
                    f && c.ticket ? Math.round(f.valor / c.ticket) : null;
                  return (
                    <tr key={c.id} className={marcado ? "" : "opacity-45"}>
                      <td className={td}>
                        <Checkbox
                          checked={marcado}
                          onChange={() => {
                            setSelecionados((s) =>
                              s.includes(c.id)
                                ? s.filter((x) => x !== c.id)
                                : [...s, c.id]
                            );
                            setSalvo(false);
                          }}
                          aria-label={c.nome}
                        />
                      </td>
                      <td className={td}>
                        <span className="flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                            style={{ background: c.cor }}
                          />
                          <span className="text-[12.5px] text-ink">{c.nome}</span>
                        </span>
                      </td>
                      <td className={`${td} text-right num text-[12.5px] text-ink-2`}>
                        {moneyShort(c.receitaRecente)}
                      </td>
                      <td className={`${td} text-right num text-[12.5px] text-ink-2`}>
                        {pct(c.peso, 1)}
                      </td>
                      <td className={`${td} text-right`}>
                        {!marcado || !f ? (
                          <span className="text-[12px] text-ink-3">—</span>
                        ) : cravado ? (
                          /* Cravado: campo editável, com o cadeado para soltar. */
                          <div className="flex items-center justify-end gap-1.5">
                            <Input
                              inputMode="decimal"
                              autoFocus
                              value={fixos[c.id] ?? ""}
                              onChange={(e) => {
                                setFixos((x) => ({ ...x, [c.id]: e.target.value }));
                                setSalvo(false);
                              }}
                              className="w-32 text-right"
                              aria-label={`Meta de ${c.nome}`}
                            />
                            <button
                              onClick={() => soltar(c.id)}
                              title="Voltar ao rateio automático"
                              className="w-6 h-6 flex items-center justify-center rounded-r1 text-brand hover:bg-panel-3"
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          /* Rateado: clicar no cadeado crava o valor atual. */
                          <div className="flex items-center justify-end gap-1.5">
                            <div className="flex flex-col items-end leading-tight">
                              <span className="num text-[13px] font-semibold text-ink">
                                {money(f.valor)}
                              </span>
                              <span className="num text-[12px] text-ink-3">
                                {pct(f.peso, 1)} do total
                              </span>
                            </div>
                            <button
                              onClick={() => cravar(c.id, f.valor)}
                              title="Cravar esta meta e ratear o resto"
                              className="w-6 h-6 flex items-center justify-center rounded-r1 text-ink-3 hover:text-ink hover:bg-panel-3"
                            >
                              <Unlock className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                      <td className={`${td} text-right num text-[12.5px] text-ink-3`}>
                        {pedidosAlvo != null ? count(pedidosAlvo) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {valorTotal > 0 && (
            <div className="px-4 py-2 border-t border-line flex items-baseline justify-between">
              <span className="text-[12px] text-ink-3">
                Soma das fatias
              </span>
              <span className="num text-[13px] font-semibold text-ink">
                {money(
                  [...fatias.values()].reduce((s, f) => s + f.valor, 0)
                )}
              </span>
            </div>
          )}
        </Panel>

        {/* ── Dias ── */}
        <Panel className="overflow-hidden">
          <div className="px-4 py-2.5 border-b border-line flex items-baseline gap-4 flex-wrap">
            <p className="text-[13px] font-semibold text-ink">
              {MESES[mes - 1]} de {ano}, dia a dia
            </p>
            <span className="num text-[12px] text-ink-3">
              meta {moneyShort(metaDoMes)}
            </span>
            {decorridos.length > 0 && (
              <span className="text-[12px] text-ink-3">
                até aqui{" "}
                <span
                  className={`num font-medium ${
                    realizado >= metaAteAgora ? "text-up" : "text-down"
                  }`}
                >
                  {moneyShort(realizado)}
                </span>{" "}
                de {moneyShort(metaAteAgora)}
                {metaAteAgora > 0 && (
                  <span className="num ml-1">
                    ({pct((realizado * 100) / metaAteAgora, 0)})
                  </span>
                )}
              </span>
            )}
          </div>

          {metaDoMes === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-[13px] text-ink-2">
                Nenhuma meta distribuída para este mês.
              </p>
              <p className="text-[12px] text-ink-3 mt-1">
                Informe o valor acima e clique em Distribuir meta.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-px bg-line">
              {dias.map((d) => {
                const bateu = d.realizado != null && d.realizado >= d.meta;
                const editando = editandoDia === d.data;
                return (
                  <div
                    key={d.data}
                    className="bg-panel p-2 min-h-[86px] flex flex-col"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="num text-[12px] text-ink-3">
                        {d.data.slice(8, 10)} {DOW[d.diaSemana]}
                      </span>
                      <button
                        onClick={() => {
                          if (d.manual) {
                            void gravarDia(d.data, false);
                          } else {
                            setEditandoDia(d.data);
                            setValorDia(String(d.meta).replace(".", ","));
                          }
                        }}
                        className={`transition-colors ${
                          d.manual ? "text-brand" : "text-ink-3 hover:text-ink-2"
                        }`}
                        aria-label={d.manual ? "Soltar o dia" : "Fixar o dia"}
                        title={
                          d.manual
                            ? "Fixado à mão — clique para devolver ao rateio"
                            : "Fixar este dia"
                        }
                      >
                        {d.manual ? (
                          <Lock className="w-3 h-3" />
                        ) : (
                          <Unlock className="w-3 h-3" />
                        )}
                      </button>
                    </div>

                    {editando ? (
                      <div className="flex flex-col gap-1">
                        <Input
                          inputMode="decimal"
                          value={valorDia}
                          autoFocus
                          onChange={(e) => setValorDia(e.target.value)}
                          className="h-7 text-[12px]"
                        />
                        <div className="flex gap-1">
                          <Button
                            variant="primary"
                            className="h-6 px-2 text-[12px] flex-1"
                            disabled={salvando}
                            onClick={() => gravarDia(d.data, true)}
                          >
                            Fixar
                          </Button>
                          <Button
                            className="h-6 px-2 text-[12px]"
                            onClick={() => setEditandoDia(null)}
                          >
                            ✕
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <span className="num text-[13px] text-ink font-medium leading-none">
                          {moneyShort(d.meta)}
                        </span>
                        {d.realizado != null && (
                          <span
                            className={`num text-[12px] mt-1 ${
                              bateu ? "text-up" : "text-down"
                            }`}
                          >
                            {moneyShort(d.realizado)}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        <Disclosure title="O que acontece com essa meta" className="mt-3">
          <p className="mt-2">
              Ela alimenta o anual e a tela de Lançamentos, onde o alvo do dia
              aparece ao lado do realizado. Ajustar um dia aqui — fixando com o
              cadeado — redistribui o restante do mês entre os dias livres, então
              o total continua fechando com o que você definiu.
            </p>
        </Disclosure>
      </PageBody>
    </>
  );
}

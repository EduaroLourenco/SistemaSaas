"use client";

import * as React from "react";
import { PageHeader, PageBody } from "@/components/layout/app-shell";
import { Button, Panel, PanelHeader, Badge, Delta } from "@/components/ui/primitives";
import { Segmented, Checkbox, SectionTitle } from "@/components/ui/controls";
import { AXIS, GRID } from "@/components/ui/chart";
import type { FormatoDeck as FormatoBase } from "@/mock/relatorios";
type FormatoDeck = FormatoBase | "mensal";
import { money, moneyShort, count, pct } from "@/lib/format";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import { Play, ChevronLeft, ChevronRight, X, Presentation } from "lucide-react";

import { SeletorCanais } from "@/components/ui/seletor-canais";
import { TrocaRoteiro } from "./troca-roteiro";
import { montarRoteiro, type Slide } from "@/lib/roteiro";
import type { DadosApresentacao } from "@/lib/dados/apresentacao";


/** Recortes prontos. "Personalizada" abre o calendário. */
const FORMATOS: { value: FormatoDeck; label: string; descricao: string }[] = [
  { value: "diaria", label: "Diária", descricao: "O último dia fechado (sem hoje), contra o mesmo dia da semana anterior." },
  { value: "semanal", label: "Semanal", descricao: "Os últimos 7 dias fechados (sem hoje), contra os 7 anteriores." },
  { value: "mensal", label: "Mensal", descricao: "Último mês civil fechado com dados, comparado ao mês civil anterior." },
  { value: "personalizada", label: "Personalizada", descricao: "Escolha o intervalo — a comparação é com o período de mesmo tamanho logo antes." },
];


function valorFormatado(s: Slide) {
  if (s.disponivel === false) return "—";
  if (s.formato === "money") return money(s.valor);
  if (s.formato === "pct") return pct(s.valor);
  return count(s.valor);
}

/** Recuo em dias a partir de uma data ISO. */
function recuar(iso: string, dias: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}

export default function Apresentacao({ dados }: { dados: DadosApresentacao }) {
  const [formato, setFormato] = React.useState<FormatoDeck>("semanal");
  const [canais, setCanais] = React.useState<string[]>([]);
  const [emTelaCheia, setEmTelaCheia] = React.useState(false);

  /*
   * O intervalo personalizado nasce igual ao semanal, para o calendário
   * abrir num recorte válido em vez de vazio.
   */
  const [de, setDe] = React.useState(() =>
    dados.ultimaData ? recuar(dados.ultimaData, 6) : ""
  );
  const [ate, setAte] = React.useState(dados.ultimaData);

  const intervalo = React.useMemo(() => {
    if (!dados.ultimaData) return { de: "", ate: "" };
    if (formato === "diaria") return { de: dados.ultimaData, ate: dados.ultimaData };
    if (formato === "semanal")
      return { de: recuar(dados.ultimaData, 6), ate: dados.ultimaData };
    if (formato === "mensal") {
      const [ano, mes] = dados.ultimaData.split("-").map(Number);
      const fim = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
      const mesFechado = dados.ultimaData === fim ? mes : mes - 1;
      return { de: new Date(Date.UTC(ano, mesFechado - 1, 1)).toISOString().slice(0, 10), ate: new Date(Date.UTC(ano, mesFechado, 0)).toISOString().slice(0, 10) };
    }
    // Personalizada: inverte se vier ao contrário, em vez de devolver vazio.
    return de <= ate ? { de, ate } : { de: ate, ate: de };
  }, [formato, de, ate, dados.ultimaData]);

  const SLIDES: Slide[] = React.useMemo(
    () =>
      dados.vazio
        ? []
        : montarRoteiro(
            dados.linhas,
            dados.canais,
            intervalo.de,
            intervalo.ate,
            canais,
            formato === "mensal" && intervalo.de ? { de: new Date(Date.parse(intervalo.de + "T00:00:00Z") - 86400000).toISOString().slice(0, 7) + "-01", ate: recuar(intervalo.de, 1) } : undefined
          ),
    [dados, intervalo, canais, formato]
  );

  const [selecionados, setSelecionados] = React.useState<string[]>([]);

  // Slide novo entra marcado; o que sumiu do roteiro sai da seleção.
  React.useEffect(() => {
    setSelecionados((atual) => {
      const ids = SLIDES.map((s) => s.id);
      const mantidos = atual.filter((id) => ids.includes(id));
      return mantidos.length ? mantidos : ids;
    });
  }, [SLIDES]);

  function trocarFormato(f: FormatoDeck) {
    setFormato(f);
  }

  function alternar(id: string) {
    setSelecionados((s) =>
      s.includes(id) ? s.filter((x) => x !== id) : [...s, id]
    );
  }

  // Mantém a ordem canônica dos slides, não a ordem de clique.
  const roteiro = React.useMemo(
    () => SLIDES.filter((s) => selecionados.includes(s.id)),
    [SLIDES, selecionados]
  );

  const descricaoFormato = FORMATOS.find((f) => f.value === formato)!.descricao;

  return (
    <>
      <PageHeader
        title="Apresentação"
        breadcrumb="Relatórios"
        help="Roteiro de reunião em tela cheia, recalculado a cada abertura"
        actions={
          <div className="flex flex-wrap items-center gap-2"><TrocaRoteiro atual="resultado" /><Button
            size="sm"
            variant="primary"
            disabled={roteiro.length === 0}
            onClick={() => setEmTelaCheia(true)}
          >
            <Play className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Iniciar apresentação</span>
            <span className="sm:hidden">Iniciar</span>
          </Button></div>
        }
        filters={
          <Segmented<FormatoDeck>
            options={FORMATOS.map((f) => ({ value: f.value, label: f.label }))}
            value={formato}
            onChange={trocarFormato}
          />
        }
      />

      <PageBody className="presentation-workspace">
        <div className="flex flex-wrap items-center gap-3">
          <SeletorCanais grupos={[{ opcoes: dados.canais.map((c) => ({ valor: c.id, rotulo: c.nome })) }]} selecionados={canais} aoAplicar={setCanais} />
          {formato === "personalizada" && <><input aria-label="Data inicial" type="date" min={dados.primeiraData} max={dados.ultimaData} value={de} onChange={e => { if (e.target.value) setDe(e.target.value); }} /><input aria-label="Data final" type="date" min={dados.primeiraData} max={dados.ultimaData} value={ate} onChange={e => { if (e.target.value) setAte(e.target.value); }} /></>}
        </div>
        <div className="border-b border-line pb-4">
          <p className="text-[12px] text-ink-2">
            <span className="font-semibold text-ink">Formato: </span>
            {descricaoFormato}
          </p>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
          <Panel className="overflow-hidden h-fit">
            <PanelHeader
              title="Indicadores"
              hint="marque o que entra"
              action={
                <span className="num text-[12px] text-ink-2">
                  {roteiro.length}/{SLIDES.length}
                </span>
              }
            />
            <ul className="divide-y divide-line">
              {SLIDES.map((s) => (
                <li key={s.id} className="px-4 py-2.5">
                  <Checkbox
                    checked={selecionados.includes(s.id)}
                    onChange={() => alternar(s.id)}
                    label={s.titulo}
                  />
                </li>
              ))}
            </ul>
            <div className="px-4 py-3 border-t border-line flex gap-2">
              <Button
                size="sm"
                onClick={() => setSelecionados(SLIDES.map((s) => s.id))}
              >
                Todos
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelecionados([])}>
                Nenhum
              </Button>
            </div>
          </Panel>

          <div className="space-y-3">
            <SectionTitle
              title="Prévia do roteiro"
              hint={
                roteiro.length === 0
                  ? "Marque ao menos um indicador para montar a apresentação."
                  : `${roteiro.length} slides, na ordem em que vão aparecer.`
              }
            />

            {roteiro.length > 0 && (
              <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
                {roteiro.map((s, i) => (
                  <div key={s.id} className="presentation-preview panel p-6">
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="num text-[12px] font-semibold text-ink-3">
                            {String(i + 1).padStart(2, "0")}
                          </span>
                          <span className="text-[13px] font-semibold text-ink break-words">
                            {s.titulo}
                          </span>
                        </span>
                        <span className="block text-[12px] text-ink-3 mt-0.5">
                          {s.subtitulo}
                        </span>
                      </span>
                      {s.comparavel !== false ? <Delta value={s.delta} inverse={s.inverso} /> : <span className="text-[12px] text-ink-3">Sem comparação</span>}
                    </div>

                    <p className="num text-[32px] font-semibold tracking-tight text-ink mt-5 leading-tight">
                      {valorFormatado(s)}
                    </p>
                    <p className="text-[12px] text-ink-2 mt-2 leading-relaxed">
                      {s.comentario}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </PageBody>

      {emTelaCheia && roteiro.length > 0 && (
        <ModoApresentacao slides={roteiro} recorte={[intervalo.de, intervalo.ate].map(d => d.split("-").reverse().join("/")).join(" a ")} onSair={() => setEmTelaCheia(false)} />
      )}
    </>
  );
}

/* ══════════════════════════════════════════════════════════════
   Modo tela cheia
   ══════════════════════════════════════════════════════════════ */

function ModoApresentacao({
  slides,
  recorte,
  onSair,
}: {
  slides: Slide[];
  recorte: string;
  onSair: () => void;
}) {
  const [i, setI] = React.useState(0);
  const [passo, setPasso] = React.useState(0);
  const [reduzir, setReduzir] = React.useState(true);
  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const atualizar = () => setReduzir(mq.matches);
    atualizar(); mq.addEventListener("change", atualizar);
    return () => mq.removeEventListener("change", atualizar);
  }, []);
  const s = slides[i];
  const dialogo = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    const elemento = dialogo.current;
    const anterior = document.activeElement as HTMLElement | null;
    if (elemento && !elemento.open) elemento.showModal();
    return () => {
      if (elemento?.open) elemento.close();
      requestAnimationFrame(() => { if (anterior?.isConnected) anterior.focus(); });
    };
  }, []);

  const avancar = React.useCallback(
    () => {
      if (passo < 2) setPasso(passo + 1);
      else if (i < slides.length - 1) { setI(i + 1); setPasso(0); }
    },
    [i, passo, slides.length]
  );
  const voltar = React.useCallback(() => {
    if (passo > 0) setPasso(passo - 1);
    else if (i > 0) { setI(i - 1); setPasso(2); }
  }, [i, passo]);

  React.useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Tab" && dialogo.current) {
        const controles = [...dialogo.current.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden");
        const primeiro = controles[0], ultimo = controles.at(-1);
        if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo?.focus(); }
        else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro?.focus(); }
        return;
      }
      if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); avancar(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); voltar(); }
      else if (e.key === "Escape") onSair();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [avancar, voltar, onSair]);

  const formatarEixo = (v: number) =>
    s.formato === "money" ? moneyShort(v) : s.formato === "pct" ? `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : count(v);

  return (
    <dialog ref={dialogo} className="presentation-screen fixed inset-0 z-50 bg-ground flex flex-col" aria-label="Apresentação em tela cheia" onCancel={(event) => { event.preventDefault(); onSair(); }}>
      {/* topo */}
      <div className="flex items-center justify-between gap-3 px-4 sm:px-8 h-14 shrink-0">
        <span className="flex items-center gap-2 min-w-0">
          <Presentation className="w-4 h-4 text-ink-3 shrink-0" strokeWidth={1.75} />
          <span className="text-[12px] leading-4 text-ink-3">
            Reunião · {recorte}
          </span>
        </span>
        <button
          onClick={onSair}
          className="w-9 h-9 shrink-0 rounded-r1 flex items-center justify-center text-ink-2 hover:bg-panel-3 hover:text-ink transition-colors"
          aria-label="Sair da apresentação"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* slide */}
      <div key={s.id} className="flex-1 min-h-0 px-4 sm:px-8 pb-4 flex flex-col justify-center max-w-6xl w-full mx-auto">
        <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-brand">
          {s.titulo}
        </p>
        <p className="text-[14px] text-ink-3 mt-1">{s.subtitulo}</p>

        <div className="flex items-end gap-4 flex-wrap mt-5">
          <p className="num text-[clamp(2.5rem,9vw,5.5rem)] font-semibold text-ink leading-[0.95]">
            {valorFormatado(s)}
          </p>
          <span className="mb-2 flex items-center gap-2" style={{ visibility: passo >= 1 ? "visible" : "hidden" }}>
            {s.comparavel !== false ? <><Delta value={s.delta} inverse={s.inverso} className="text-[16px]" /><span className="text-[13px] text-ink-3">vs. período anterior</span></> : <span className="text-[13px] text-ink-3">Sem comparação válida</span>}
          </span>
        </div>

        <div className="h-[clamp(140px,26vh,280px)] mt-6 -ml-2">
          {passo >= 1 && s.serie.length > 0 && <ResponsiveContainer width="100%" height="100%">
            {s.tipo === "linha" ? (
              <LineChart
                data={s.serie}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid {...GRID} />
                <XAxis dataKey="rotulo" {...AXIS} minTickGap={20} />
                <YAxis {...AXIS} width={56} tickFormatter={formatarEixo} />
                <Line
                  type="monotone"
                  dataKey="valor"
                  stroke="var(--s1)"
                  strokeWidth={2.5}
                  dot={false}
                  isAnimationActive={!reduzir} animationDuration={650}
                />
              </LineChart>
            ) : (
              <BarChart
                data={s.serie}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid {...GRID} />
                <XAxis
                  dataKey="rotulo"
                  {...AXIS}
                  interval={0}
                  tick={{ ...AXIS.tick, fontFamily: "var(--f-ui)" }}
                />
                <YAxis {...AXIS} width={56} tickFormatter={formatarEixo} />
                <Bar
                  dataKey="valor"
                  fill="var(--s1)"
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={!reduzir} animationDuration={650}
                />
              </BarChart>
            )}
          </ResponsiveContainer>}
        </div>

        <p className="text-[clamp(0.8125rem,1.6vw,1rem)] text-ink-2 mt-5 max-w-3xl leading-relaxed">
          {passo >= 2 ? s.comentario : "\u00a0"}
        </p>
      </div>

      {/* rodapé */}
      <div className="shrink-0">
        <div className="h-0.5 bg-panel-3">
          <div
            className="h-full bg-brand transition-[width] duration-200"
            style={{ width: `${((i * 3 + passo + 1) / (slides.length * 3)) * 100}%` }}
          />
        </div>
        <div
          className="flex items-center justify-between gap-3 px-4 sm:px-8 h-14"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <span className="num text-[13px] text-ink-3">
            {i + 1} / {slides.length} · {passo + 1}/3
          </span>
          <span className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={voltar}
              disabled={i === 0 && passo === 0}
              className="h-9 w-9 px-0 sm:w-auto sm:px-3"
            >
              <ChevronLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Anterior</span>
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={avancar}
              disabled={i === slides.length - 1 && passo === 2}
              className="h-9 w-9 px-0 sm:w-auto sm:px-3"
            >
              <span className="hidden sm:inline">Próximo</span>
              <ChevronRight className="w-4 h-4" />
            </Button>
          </span>
        </div>
      </div>

      {/* toque nas metades da tela — só no celular */}
      <button
        onClick={voltar}
        aria-label="Slide anterior"
        className="sm:hidden absolute left-0 top-14 bottom-14 w-1/3"
      />
      <button
        onClick={avancar}
        aria-label="Próximo slide"
        className="sm:hidden absolute right-0 top-14 bottom-14 w-1/3"
      />
    </dialog>
  );
}

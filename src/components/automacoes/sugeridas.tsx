"use client";

import * as React from "react";
import { AlertTriangle, ChevronDown, LineChart, Pencil, RefreshCw, Search, X, Upload } from "lucide-react";
import { gerizoFetch, DemoLink as Link } from "@/lib/demo/runtime";
import { BlocoCab, Cartao, ExemploAnimado, Frase, PainelRegras, type CenaExemplo, type RegraNoMapa } from "@/components/promocoes/painel-regras";
import { AumentoPct } from "@/components/promocoes/regras-planilha";
import { Badge, Button, EmptyState, Panel, Skeleton } from "@/components/ui/primitives";
import { Checkbox, Field, Input, Segmented, Select, Sheet, Toggle } from "@/components/ui/controls";
import { FotoAnuncio } from "@/components/ui/foto-anuncio";
import { count, money } from "@/lib/format";
import type { DadosSugestoes, SugestoesDaConta } from "@/lib/dados/sugestoes";
import {
  REGRAS_DE_PRECO,
  REGRAS_DO_ROBO,
  efeitoDaRegra,
  virarAlvo,
  virarRegra,
  sugerir,
  cobertura,
  comTabela,
  desempenhoPorPreco,
  estadoDaRegra,
  margemNoPreco,
  sugerirTodos,
  type Ajuste,
  type CodigoRegra,
  type RegraDePreco,
  type Decisao,
  type DiaDoAnuncio,
  type Grupo,
  type ItemBruto,
  type Opcao,
  type EfeitoRegra,
  type Parametros,
  type TabelaPromocao,
  type Sugestao,
} from "@/lib/planilhas/sugestoes-promocao";
import type { PedidoDeAceite } from "@/lib/planilhas/corpo-promocao";
import { EscolhaDaBase, TabelaSheet, type FiltroTabela } from "./tabela";
import "./sugeridas.css";

/**
 * Promoções sugeridas: a linha em destaque no topo da lista e o painel.
 *
 * O servidor só junta o dado bruto (`/api/automacoes/sugestoes`, uma conta
 * por vez — a conta a prazo da Probel leva minutos). A DECISÃO roda aqui,
 * com `sugerirTodos`: o lápis troca tolerância, mínimo ou preço e a lista
 * se recalcula na hora, sem voltar ao servidor.
 *
 * Nada sai para o Mercado Livre sem a revisão, e a rota de envio relê
 * cada item no canal antes de mandar (`conferir: true`).
 *
 * Spec: .scratch/promocoes-sugeridas/spec.md
 */

type Contexto = Omit<DadosSugestoes, "itens" | "falhas" | "lidoEm">;
type EstadoConta = { estado: "lendo" } | { estado: "ok"; dados: SugestoesDaConta } | { estado: "erro"; erro: string };

type Aba = Grupo | "no_minimo" | "fora_tabela" | "nao_atrativa";
const ABAS: { k: Aba; rotulo: string }[] = [
  { k: "aceitar", rotulo: "Para aceitar" },
  { k: "no_minimo", rotulo: "Preço nosso" },
  { k: "baixar", rotulo: "Baixar preço" },
  { k: "fora_tabela", rotulo: "Fora da tabela" },
  { k: "nao_atrativa", rotulo: "Não atrativas" },
  { k: "alerta", rotulo: "Alertas" },
  { k: "no_alvo", rotulo: "No alvo" },
  { k: "fora", rotulo: "Sem promoção" },
];

/** Um item pode aparecer em mais de uma aba; o envio leva uma opção só. */
const naAba = (s: Sugestao, aba: Aba) =>
  aba === "no_minimo" ? s.noMinimo.length > 0
  : aba === "fora_tabela" ? s.foraDaTabela.length > 0
  : aba === "nao_atrativa" ? s.naoAtrativas.length > 0
  : aba === "fora" ? s.grupo === "fora" && !s.noMinimo.length && !s.foraDaTabela.length && !s.naoAtrativas.length
  : s.grupo === aba;

const opcoesDaAba = (s: Sugestao, aba: Aba): Opcao[] =>
  aba === "no_minimo" ? s.noMinimo : aba === "fora_tabela" ? s.foraDaTabela : aba === "nao_atrativa" ? [] : s.opcoes;

/* ── Filtro por regra: dentro do mesmo tipo soma, entre tipos cruza ── */
const FILTROS: { k: string; tipo: string; rotulo: string; vale: (s: Sugestao, o: Opcao | null, marcada: boolean) => boolean }[] = [
  { k: "marcadas", tipo: "marcacao", rotulo: "Selecionadas", vale: (_s, _o, m) => m },
  { k: "na_tabela", tipo: "tabela", rotulo: "Na tabela", vale: (s, o) => o != null && posicao(s, o) === "na_tabela" },
  { k: "tolerancia", tipo: "tabela", rotulo: "Abaixo · tolerância", vale: (s, o) => o != null && posicao(s, o) === "tolerancia" },
  { k: "giro", tipo: "tabela", rotulo: "Abaixo · tolerância de giro", vale: (s, o) => o != null && posicao(s, o) === "giro" },
  { k: "fora", tipo: "tabela", rotulo: "Abaixo · fora da tolerância", vale: (s, o) => o != null && posicao(s, o) === "fora" },
  { k: "meli_paga", tipo: "regra", rotulo: "Meli paga a diferença", vale: (_s, o) => o?.regra === "meli_paga" },
  { k: "entrar", tipo: "regra", rotulo: "Entrar com preço nosso", vale: (_s, o) => o?.acao === "entrar" },
  { k: "sobe", tipo: "regra", rotulo: "Agendada: sobe", vale: (_s, o) => o?.acao === "reescrever" && o.comprador > (o.precoAtual ?? 0) },
  { k: "desce", tipo: "regra", rotulo: "Agendada: desce", vale: (_s, o) => o?.acao === "reescrever" && o.comprador < (o.precoAtual ?? 0) },
  { k: "parado", tipo: "giro", rotulo: "Parado", vale: (s) => s.giro.parado },
  { k: "sobrando", tipo: "giro", rotulo: "Estoque sobrando", vale: (s) => s.giro.sobrando },
  { k: "acabando", tipo: "giro", rotulo: "Estoque acabando", vale: (s) => s.giro.acabando },
];

function posicao(s: Sugestao, o: Opcao): "na_tabela" | "tolerancia" | "giro" | "fora" {
  if (s.minimo == null || o.recebe >= s.minimo - 0.005) return "na_tabela";
  if (o.recebe >= s.pisoSemGiro! - 0.005) return "tolerancia";
  return o.recebe >= s.minimoEfetivo! - 0.005 ? "giro" : "fora";
}

const ACAO: Record<Opcao["acao"], string> = { aceitar: "Aceitar", entrar: "Entrar", baixar: "Baixar", reescrever: "Reescrever" };
const FONTE: Record<string, string> = { tabela: "tabela", formula_base: "Fórmula base", custo: "margem", ajustado: "ajustado" };
const dataCurta = (iso: string | null) =>
  iso ? new Date(iso + (iso.length === 10 ? "T12:00:00" : "")).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "";
const contaCurta = (nome: string) => nome.split("—")[0].trim();

/* ══ A linha em destaque ══════════════════════════════════════ */

export function LinhaSugeridas({ aberta, onAbrir }: { aberta: boolean; onAbrir: () => void }) {
  return (
    <button type="button" className="sug-linha" aria-expanded={aberta} onClick={onAbrir}>
      <span className="sug-linha-marca" aria-hidden="true">★</span>
      <span className="sug-linha-id">
        <span className="nm">Promoções sugeridas</span>
        <span className="sub">tabela de preço, convites e giro de estoque, numa lista só</span>
      </span>
      <span className="sug-linha-acao">{aberta ? "Fechar" : "Abrir"}</span>
    </button>
  );
}

/* ══ O painel ═════════════════════════════════════════════════ */

/** Busca por produto: só lê ao enviar, porque cada busca vai ao canal. */
export function BuscaProduto({ atual, onBuscar }: { atual: string; onBuscar: (q: string) => void }) {
  const [texto, setTexto] = React.useState(atual);
  return (
    <form className="sug-busca" role="search" onSubmit={(e) => { e.preventDefault(); const t = texto.trim(); if (!t || t.length >= 3) onBuscar(t); }}>
      <Input value={texto} minLength={3} maxLength={120} onChange={(e) => setTexto(e.target.value)} placeholder="Produto, SKU ou MLB" aria-label="Buscar produto" />
      <Button type="submit" variant="primary"><Search size={15} /> Buscar</Button>
      {atual && <Button type="button" variant="ghost" onClick={() => { setTexto(""); onBuscar(""); }}><X size={15} /> Limpar</Button>}
    </form>
  );
}

/** Com `busca`, lê só os anúncios que casam e mostra todas as promoções de cada um. */
export function PainelSugeridas({ contaFiltro, busca = "" }: { contaFiltro: string; busca?: string }) {
  const contaDaBusca = busca ? contaFiltro : "";
  const [ctx, setCtx] = React.useState<Contexto | null>(null);
  const [erroCtx, setErroCtx] = React.useState<string | null>(null);
  const [contas, setContas] = React.useState<Map<string, EstadoConta>>(new Map());
  const [params, setParams] = React.useState<Parametros | null>(null);
  const [ajustes, setAjustes] = React.useState<Map<string, Ajuste>>(new Map());
  const [escolha, setEscolha] = React.useState<Map<string, string>>(new Map());
  const [marcacao, setMarcacao] = React.useState<Map<string, boolean>>(new Map());
  const [aba, setAba] = React.useState<Aba>("aceitar");
  const [filtros, setFiltros] = React.useState<Set<string>>(new Set());
  const [lapis, setLapis] = React.useState<Sugestao[] | null>(null);
  const [simular, setSimular] = React.useState<Sugestao | null>(null);
  const [tabela, setTabela] = React.useState<TabelaPromocao | null>(null);
  const [erroTabela, setErroTabela] = React.useState<string | null>(null);
  const [verTabela, setVerTabela] = React.useState<{ filtro: FiltroTabela; vista: "preco" | "margem" } | null>(null);
  const [revisar, setRevisar] = React.useState(false);
  const [aviso, setAviso] = React.useState<string | null>(null);

  const carregar = React.useCallback(async (forcar = false) => {
    setErroCtx(null);
    try {
      const r = await gerizoFetch("/api/automacoes/sugestoes");
      const c = await r.json();
      if (!r.ok) throw new Error(c.erro ?? "não consegui abrir as sugestões");
      setCtx(c);
      setParams((p) => p ?? c.parametros);
      /* Uma conta por vez: a cota do canal é uma só, e a primeira conta
         aparece enquanto a próxima ainda lê. */
      for (const conta of c.contas as Contexto["contas"]) {
        if (contaDaBusca && conta.id !== contaDaBusca) continue;
        setContas((m) => new Map(m).set(conta.id, { estado: "lendo" }));
        try {
          const q = new URLSearchParams({ conta: conta.id, ...(busca ? { busca } : {}), ...(forcar ? { forcar: "1" } : {}) });
          const rc = await gerizoFetch(`/api/automacoes/sugestoes?${q}`);
          const d = await rc.json();
          setContas((m) => new Map(m).set(conta.id, rc.ok ? { estado: "ok", dados: d } : { estado: "erro", erro: d.erro ?? "falhou" }));
        } catch (e) {
          setContas((m) => new Map(m).set(conta.id, { estado: "erro", erro: String(e) }));
        }
      }
    } catch (e) {
      setErroCtx(e instanceof Error ? e.message : String(e));
    }
  }, [busca, contaDaBusca]);
  React.useEffect(() => { void carregar(); }, [carregar]);

  /* Preço e custo são só banco: voltam em segundos, sem reler os convites. */
  const carregarTabela = React.useCallback(async () => {
    setErroTabela(null);
    try {
      const r = await gerizoFetch("/api/automacoes/tabela");
      const j = await r.json();
      if (!r.ok) throw new Error(j.erro ?? "não consegui abrir a tabela");
      setTabela(j);
    } catch (e) {
      setErroTabela(e instanceof Error ? e.message : String(e));
    }
  }, []);
  React.useEffect(() => { void carregarTabela(); }, [carregarTabela]);

  /** Devolve o erro, se não gravou. */
  const gravarParams = React.useCallback(async (p: Parametros): Promise<string | null> => {
    const r = await gerizoFetch("/api/automacoes/robo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(p),
    }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (!r?.ok || !j) return j?.erro ?? "não consegui guardar a escolha";
    setParams(j.parametros);
    return null;
  }, []);

  const itens = React.useMemo(() => {
    const todos: ItemBruto[] = [];
    for (const [id, e] of contas) if (e.estado === "ok" && (!contaFiltro || id === contaFiltro)) todos.push(...e.dados.itens);
    return todos;
  }, [contas, contaFiltro]);

  const porSku = React.useMemo(() => new Map((tabela?.linhas ?? []).map((l) => [l.sku.trim().toUpperCase(), l])), [tabela]);
  const itensVivos = React.useMemo(
    () => itens.map((i) => comTabela(i, i.sku ? porSku.get(i.sku.trim().toUpperCase()) : undefined, tabela?.vigencia ?? null)),
    [itens, porSku, tabela]
  );
  /* Sem a tabela lida, custo e margem do produto não estão aqui: não sugere por eles. */
  const esperaTabela = params != null && params.baseMinimo !== "preco" && !tabela;
  const sugestoes = React.useMemo(
    () => (params && !esperaTabela ? sugerirTodos(itensVivos, params, ajustes) : []),
    [itensVivos, params, ajustes, esperaTabela]
  );
  const porAba = React.useMemo(
    () => new Map(ABAS.map((a) => [a.k, sugestoes.filter((s) => naAba(s, a.k))])),
    [sugestoes]
  );

  const opcaoDe = React.useCallback(
    (s: Sugestao) => busca
      /* Na busca só vai o que a pessoa marcou: se a opção sumiu, não troca por outra. */
      ? s.decisoes.find((d) => d.opcao && d.opcao.id === escolha.get(s.chave))?.opcao ?? null
      : [...s.opcoes, ...s.noMinimo, ...s.foraDaTabela].find((o) => o.id === escolha.get(s.chave)) ?? s.recomendada,
    [escolha, busca]
  );
  const marcada = React.useCallback((s: Sugestao) => Boolean(opcaoDe(s)) && (marcacao.get(s.chave) ?? (!busca && s.marcada)), [marcacao, opcaoDe, busca]);
  const selecionadas = sugestoes.filter(marcada);

  const lendo = [...contas.values()].some((e) => e.estado === "lendo");
  const nomeLendo = ctx?.contas.find((c) => contas.get(c.id)?.estado === "lendo")?.nome;
  const daAba = porAba.get(aba) ?? [];
  /* A opção que esta aba mostra, e se é ela que está marcada para envio. */
  const opcaoNaAba = (s: Sugestao) => {
    const lista = opcoesDaAba(s, aba);
    return lista.find((o) => o.id === escolha.get(s.chave)) ?? lista[0] ?? null;
  };
  const marcadaNaAba = (s: Sugestao) => marcada(s) && opcaoDe(s)?.id === opcaoNaAba(s)?.id;
  const passa = (s: Sugestao, ativos: Set<string>) =>
    [...new Set(FILTROS.filter((f) => ativos.has(f.k)).map((f) => f.tipo))].every((tipo) =>
      FILTROS.some((f) => f.tipo === tipo && ativos.has(f.k) && f.vale(s, opcaoNaAba(s), marcadaNaAba(s)))
    );
  const comFiltro = aba !== "alerta" && aba !== "nao_atrativa";
  const chips = comFiltro
    ? FILTROS.map((f) => ({ ...f, n: daAba.filter((s) => f.vale(s, opcaoNaAba(s), marcadaNaAba(s))).length })).filter((f) => f.n > 0 || filtros.has(f.k))
    : [];
  const visiveis = comFiltro ? daAba.filter((s) => passa(s, filtros)) : daAba;
  const acionaveis = visiveis.filter((s) => opcaoNaAba(s));
  const todasMarcadas = acionaveis.length > 0 && acionaveis.every(marcadaNaAba);
  const marcar = (s: Sugestao, v: boolean) => {
    if (v) setEscolha((m) => new Map(m).set(s.chave, opcaoNaAba(s)!.id));
    setMarcacao((m) => new Map(m).set(s.chave, v));
  };

  const marcarTodas = (v: boolean) => acionaveis.forEach((s) => marcar(s, v));

  if (erroCtx) return <EmptyState title="Não consegui montar as sugestões" description={erroCtx} />;
  if (!ctx || !params) return <Skeleton className="mt-4 h-48 w-full" />;
  if (!ctx.contas.length) return <EmptyState title="Nenhuma conta do Mercado Livre conectada" />;

  const desconto = selecionadas.reduce((soma, s) => {
    const o = opcaoDe(s);
    return soma + (o && s.vitrine ? Math.max(0, s.vitrine - o.comprador) : 0);
  }, 0);

  return (
    <section className="sug-painel" aria-label={busca ? "Busca por produto" : "Promoções sugeridas"}>
      <div className="sug-topo">
        <div className="sug-heroi">
          <span className="big">{count(busca ? sugestoes.length : selecionadas.length)}</span>
          <span className="leg">
            {busca ? <>{sugestoes.length === 1 ? "anúncio" : "anúncios"} com “{busca}”</> : "selecionadas para enviar"}
            {desconto > 0 && <> · <b>{money(desconto)}</b> a menos para o comprador, somado</>}
          </span>
        </div>
        <div className="sug-acoes">
          <Button variant="ghost" onClick={() => void carregar(true)} disabled={lendo}>
            <RefreshCw size={15} className={lendo ? "animate-spin" : undefined} /> {lendo ? "Lendo…" : "Atualizar"}
          </Button>
        </div>
      </div>

      {!busca && (
        <div className="sug-painel-regras">
          <PainelDoRobo
            params={params}
            itens={itensVivos}
            onAplicar={async (p) => {
              const erro = await gravarParams(p);
              if (erro) setParams(p);
              /* Marcação e promoção escolhida eram das regras anteriores. */
              setMarcacao(new Map());
              setEscolha(new Map());
              return erro;
            }}
          />
        </div>
      )}

      {!busca && <EscolhaDaBase
        params={params}
        tabela={tabela}
        erro={erroTabela}
        onAbrir={(filtro, vista) => setVerTabela({ filtro, vista })}
      >
        <FonteDoMinimo ctx={ctx} onImportado={(m) => { setAviso(m); void carregarTabela(); void carregar(true); }} />
      </EscolhaDaBase>}
      {busca && erroTabela && <p className="sug-aviso"><AlertTriangle size={14} /> {erroTabela}</p>}

      {ctx.faltaMigracao && (
        <p className="sug-aviso"><AlertTriangle size={14} /> {ctx.faltaMigracao}</p>
      )}
      {aviso && <p className="sug-aviso ok">{aviso}</p>}
      {lendo && <p className="sug-lendo">Lendo convites de {nomeLendo ?? "…"} no Mercado Livre</p>}
      {[...contas].filter(([, e]) => e.estado === "erro").map(([id, e]) => (
        <p key={id} className="sug-aviso"><AlertTriangle size={14} /> {ctx.contas.find((c) => c.id === id)?.nome}: {(e as { erro: string }).erro}</p>
      ))}

      {busca ? (<>
        {[...contas].map(([id, e]) => e.estado === "ok" && (e.dados.naoLidos > 0 || (e.dados.cortados ?? 0) > 0) && (
          <p key={id} className="sug-aviso">
            <AlertTriangle size={14} /> {contaCurta(ctx.contas.find((c) => c.id === id)?.nome ?? "")}:{" "}
            {[(e.dados.cortados ?? 0) > 0 && `mais ${count(e.dados.cortados!)} anúncios, refine a busca`, e.dados.naoLidos > 0 && `${count(e.dados.naoLidos)} sem leitura no canal`].filter(Boolean).join(" · ")}
          </p>
        ))}
        {!sugestoes.length ? (
          <EmptyState title={lendo || (esperaTabela && !erroTabela) ? "Ainda lendo" : "Nenhum anúncio encontrado"} />
        ) : (
          <ul className="sug-lista">
            {sugestoes.map((s) => (
              <LinhaProduto
                key={s.chave}
                s={s}
                escolhida={marcada(s) ? opcaoDe(s)?.id ?? null : null}
                onMarcar={(id, v) => {
                  setEscolha((m) => new Map(m).set(s.chave, id));
                  setMarcacao((m) => new Map(m).set(s.chave, v));
                }}
                onLapis={() => setLapis([s])}
                onSimular={() => setSimular(s)}
              />
            ))}
          </ul>
        )}
      </>) : (<>
      <div className="sug-abas" role="tablist">
        {ABAS.map((a) => (
          <button key={a.k} type="button" role="tab" aria-selected={aba === a.k} onClick={() => { setAba(a.k); setFiltros(new Set()); }}>
            {a.rotulo} <span>{count(porAba.get(a.k)?.length ?? 0)}</span>
          </button>
        ))}
      </div>

      {chips.length > 0 && (
        <div className="sug-chips" role="group" aria-label="Filtrar">
          {chips.map((f) => (
            <button
              key={f.k}
              type="button"
              aria-pressed={filtros.has(f.k)}
              onClick={() => setFiltros((a) => { const n = new Set(a); if (!n.delete(f.k)) n.add(f.k); return n; })}
            >
              {f.rotulo} <span>{count(f.n)}</span>
            </button>
          ))}
        </div>
      )}

      {acionaveis.length > 0 && (
        <div className="sug-barra">
          <Checkbox checked={todasMarcadas} onChange={marcarTodas} label={todasMarcadas ? "Desmarcar todas" : aba === "no_minimo" ? `Oferecer o preço das regras nas ${count(acionaveis.length)}` : `Marcar ${acionaveis.length === daAba.length ? "todas" : `as ${count(acionaveis.length)}`}`} />
          <Button
            variant="ghost"
            disabled={!acionaveis.some(marcadaNaAba)}
            onClick={() => setLapis(acionaveis.filter(marcadaNaAba))}
          >
            <Pencil size={14} /> Ajustar marcadas
          </Button>
        </div>
      )}

      {aba === "alerta" ? (
        <Alertas lista={visiveis} onLapis={(s) => setLapis([s])} onTabela={() => setVerTabela({ filtro: params.baseMinimo === "preco" ? "preco" : params.baseMinimo === "margem" ? "custo" : "tudo", vista: params.baseMinimo === "margem" ? "margem" : "preco" })} />
      ) : !visiveis.length ? (
        <EmptyState title={lendo || (esperaTabela && !erroTabela) ? "Ainda lendo" : filtros.size ? "Nada com este filtro" : "Nada aqui"} />
      ) : (
        <ul className="sug-lista">
          {visiveis.map((s) => (
            <Linha
              key={s.chave}
              s={s}
              opcoes={opcoesDaAba(s, aba)}
              naoAtrativas={aba === "nao_atrativa"}
              opcao={opcaoNaAba(s)}
              marcada={marcadaNaAba(s)}
              onMarcar={(v) => marcar(s, v)}
              /* Trocar a promoção não marca sozinho: só segue marcada a linha que já estava. */
              onEscolher={(id) => {
                setMarcacao((m) => new Map(m).set(s.chave, marcadaNaAba(s)));
                setEscolha((m) => new Map(m).set(s.chave, id));
              }}
              onLapis={() => setLapis([s])}
              onSimular={() => setSimular(s)}
            />
          ))}
        </ul>
      )}
      </>)}

      {selecionadas.length > 0 && (
        <div className="sug-rodape">
          <span>{count(selecionadas.length)} marcadas</span>
          <Button variant="primary" onClick={() => setRevisar(true)}>Revisar e enviar</Button>
        </div>
      )}

      {lapis && (
        <Lapis
          alvo={lapis}
          params={params}
          ajustes={ajustes}
          onAplicar={(novos) => {
            setAjustes((m) => {
              const n = new Map(m);
              for (const [k, a] of novos) {
                if (a == null) n.delete(k);
                else n.set(k, a);
              }
              return n;
            });
            setLapis(null);
          }}
          onFechar={() => setLapis(null)}
        />
      )}
      {verTabela && tabela && (
        <TabelaSheet
          tabela={tabela}
          params={params}
          filtroInicial={verTabela.filtro}
          vistaInicial={verTabela.vista}
          onParams={gravarParams}
          onSalvo={carregarTabela}
          onFechar={() => setVerTabela(null)}
        />
      )}
      {simular && <Simulacao s={simular} onFechar={() => setSimular(null)} />}
      {revisar && (
        <Revisao
          itens={selecionadas.map((s) => ({ s, o: opcaoDe(s)! })).filter((x) => x.o)}
          contas={ctx.contas}
          onFechar={(enviou) => { setRevisar(false); if (enviou) void carregar(true); }}
        />
      )}
    </section>
  );
}

/* ══ De onde vem o mínimo, e o botão de importar ══════════════ */

function FonteDoMinimo({ ctx, onImportado }: { ctx: Contexto; onImportado: (msg: string) => void }) {
  const [enviando, setEnviando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const f = ctx.fonteMinimo;

  async function importar(arquivo: File) {
    setEnviando(true);
    setErro(null);
    try {
      const form = new FormData();
      form.set("arquivo", arquivo);
      const r = await gerizoFetch("/api/automacoes/preco-minimo", { method: "POST", body: form });
      const j = await r.json();
      if (!r.ok) throw new Error(j.erro ?? "não consegui importar");
      onImportado(
        `Tabela importada: ${count(j.skus)} SKUs da aba ${j.aba}` +
          (j.destaques ? `, com ${count(j.destaques.precos)} preços amarelos de ${j.destaques.aba}` : "") + "."
      );
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setEnviando(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="sug-fonte">
      <span>
        Preço mínimo:{" "}
        {f.tabela ? <b>tabela de {dataCurta(f.tabela)}</b> : f.formulaBase ? <b>Fórmula base de {dataCurta(f.formulaBase)}</b> : <b>sem tabela</b>}
      </span>
      <input
        ref={input}
        type="file"
        accept=".xlsx"
        hidden
        onChange={(e) => { const a = e.target.files?.[0]; if (a) void importar(a); }}
      />
      <Button variant="ghost" onClick={() => input.current?.click()} disabled={enviando}>
        <Upload size={14} /> {enviando ? "Importando…" : "Importar tabela"}
      </Button>
      {erro && <span className="sug-erro">{erro}</span>}
    </div>
  );
}

/* ══ Uma linha ════════════════════════════════════════════════ */

function Linha({ s, opcoes, naoAtrativas, opcao, marcada, onMarcar, onEscolher, onLapis, onSimular }: {
  s: Sugestao;
  opcoes: Opcao[];
  naoAtrativas: boolean;
  opcao: Opcao | null;
  marcada: boolean;
  onMarcar: (v: boolean) => void;
  onEscolher: (id: string) => void;
  onLapis: () => void;
  onSimular: () => void;
}) {
  const i = s.item;
  return (
    <li className={`sug-item${marcada ? " on" : ""}`}>
      <div className="sug-check">
        {opcao ? <Checkbox checked={marcada} onChange={onMarcar} aria-label={`Selecionar ${i.titulo ?? i.mlb}`} /> : <span />}
      </div>
      <FotoAnuncio src={i.foto} mlb={i.mlb} alt="" tamanho={44} className="sug-foto" />
      <div className="sug-corpo">
        <p className="sug-titulo">{i.titulo ?? i.mlb}</p>
        <p className="sug-id">
          {i.sku ?? "sem SKU"} · {i.mlb} · {i.tipoAnuncio === "premium" ? "Premium" : "Clássico"} · {contaCurta(i.contaNome)}
          {i.estoque != null && i.estoque < 40000 ? ` · estoque ${count(i.estoque)}` : ""}
        </p>

        {opcao ? (
          <div className="sug-acao">
            <span className={`sug-verbo ${opcao.acao}`}>{ACAO[opcao.acao]}</span>
            <span className="sug-promo">{opcao.nome}</span>
            <PrecoDaOpcao opcao={opcao} />
            {opcao.prazo && <span className="sug-prazo">aceitar até {dataCurta(opcao.prazo)}</span>}
          </div>
        ) : naoAtrativas ? (
          s.naoAtrativas.map((n, k) => (
            <div key={k} className="sug-acao">
              <span className="sug-promo">{n.nome}</span>
              <span className="sug-preco"><b>{money(n.comprador)}</b></span>
              {n.prazo && <span className="sug-prazo">aceitar até {dataCurta(n.prazo)}</span>}
            </div>
          ))
        ) : (
          <p className="sug-motivo">{s.motivo}</p>
        )}

        <p className="sug-numeros">
          {s.vitrine != null && <>hoje {money(s.vitrine)}</>}
          {s.minimo != null && <> · mínimo {money(s.minimo)} <i>({FONTE[s.fonteMinimo ?? "custo"]})</i></>}
          {opcao && posicao(s, opcao) !== "na_tabela" && <> · <b className="sug-falta-min">faltam {money(s.minimo! - opcao.recebe)}</b></>}
          {opcao?.margemPct != null && <> · margem {String(opcao.margemPct).replace(".", ",")}%</>}
          {i.vendas && <> · {count(i.vendas.u30)} vendas em 30 dias</>}
        </p>

        {s.tags.length > 0 && (
          <div className="sug-tags">
            {s.tags.map((t) => <Badge key={t.texto} tone={t.tom}>{t.texto}</Badge>)}
          </div>
        )}

        {opcoes.length > 1 && opcao && (
          <div className="sug-outras">
            <Select value={opcao.id} onChange={(e) => onEscolher(e.target.value)} aria-label="Escolher outra promoção">
              {opcoes.map((o) => (
                <option key={o.id} value={o.id}>
                  {ACAO[o.acao]} · {o.nome} · {money(o.comprador)}{o.recebe > o.comprador + 0.005 ? ` (recebe ${money(o.recebe)})` : ""}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>
      <div className="sug-ferramentas">
        <button type="button" onClick={onLapis} aria-label="Ajustar este item" title="Ajustar mínimo, tolerância ou preço"><Pencil size={16} /></button>
        <button type="button" onClick={onSimular} aria-label="Simular preço" title="Simular preço e desempenho"><LineChart size={16} /></button>
      </div>
    </li>
  );
}

/* ══ Um produto buscado: todas as promoções dele ══════════════ */

const ESTADO: Record<string, string> = { candidate: "Convite", pending: "Agendada", started: "Dentro" };

function LinhaProduto({ s, escolhida, onMarcar, onLapis, onSimular }: {
  s: Sugestao;
  escolhida: string | null;
  onMarcar: (id: string, v: boolean) => void;
  onLapis: () => void;
  onSimular: () => void;
}) {
  const i = s.item;
  /* O que dá para enviar primeiro; a sugerida no topo. */
  const peso = (d: Decisao) => (d.opcao && d.opcao.id === s.recomendada?.id ? 0 : d.opcao ? 1 : d.promo.status === "started" ? 2 : 3);
  const decisoes = [...s.decisoes].sort((a, b) => peso(a) - peso(b));
  return (
    <li className="sug-produto">
      <div className="sug-produto-cab">
        <FotoAnuncio src={i.foto} mlb={i.mlb} alt="" tamanho={44} className="sug-foto" />
        <div className="sug-corpo">
          <p className="sug-titulo">{i.titulo ?? i.mlb}</p>
          <p className="sug-id">
            {i.sku ?? "sem SKU"} · {i.mlb} · {i.tipoAnuncio === "premium" ? "Premium" : "Clássico"} · {contaCurta(i.contaNome)}
            {i.estoque != null && i.estoque < 40000 ? ` · estoque ${count(i.estoque)}` : ""}
          </p>
          <p className="sug-numeros">
            {[
              s.vitrine != null && `hoje ${money(s.vitrine)}`,
              s.minimo != null && `mínimo ${money(s.minimo)} (${FONTE[s.fonteMinimo ?? "custo"]})`,
              i.vendas && `${count(i.vendas.u30)} vendas em 30 dias`,
            ].filter(Boolean).join(" · ")}
          </p>
          {s.alertas.length > 0 && <p className="sug-alerta-txt"><AlertTriangle size={14} /> {s.alertas[0]}</p>}
        </div>
        <div className="sug-ferramentas">
          <button type="button" onClick={onLapis} aria-label="Ajustar este item" title="Ajustar mínimo, tolerância ou preço"><Pencil size={16} /></button>
          <button type="button" onClick={onSimular} aria-label="Simular preço" title="Simular preço e desempenho"><LineChart size={16} /></button>
        </div>
      </div>
      {!decisoes.length ? (
        <p className="sug-motivo">{s.grupo === "fora" && ["sem estoque", "na lista de fora"].includes(s.motivo) || s.motivo.startsWith("anúncio") ? s.motivo : "nenhuma promoção no canal"}</p>
      ) : (
        <ul className="sug-promos">
          {decisoes.map(({ promo, opcao, porque }, k) => {
            const nome = promo.nome ?? promo.tipo;
            const sugerida = opcao != null && opcao.id === s.recomendada?.id;
            const on = opcao != null && opcao.id === escolhida;
            return (
              <li key={`${promo.codigo}:${promo.oferta ?? k}`} className={on ? "on" : undefined}>
                <div>{opcao && <Checkbox checked={on} onChange={(v) => onMarcar(opcao.id, v)} aria-label={`${ACAO[opcao.acao]} ${nome}`} />}</div>
                <div className="sug-corpo">
                  <div className="sug-acao">
                    {opcao ? <span className={`sug-verbo ${opcao.acao}`}>{ACAO[opcao.acao]}</span> : <span className="sug-verbo nada">{ESTADO[promo.status ?? ""] ?? promo.status}</span>}
                    <span className="sug-promo">{nome}</span>
                    {sugerida && <Badge tone="up">Sugerida</Badge>}
                    {opcao ? <PrecoDaOpcao opcao={opcao} /> : (promo.preco ?? 0) > 0 && <span className="sug-preco"><b>{money(promo.preco!)}</b></span>}
                    {promo.prazo && <span className="sug-prazo">aceitar até {dataCurta(promo.prazo)}</span>}
                  </div>
                  <p className="sug-numeros">
                    {[
                      porque,
                      opcao && posicao(s, opcao) !== "na_tabela" && `faltam ${money(s.minimo! - opcao.recebe)}`,
                      opcao?.margemPct != null && `margem ${String(opcao.margemPct).replace(".", ",")}%`,
                      promo.inicio && promo.fim && `${dataCurta(promo.inicio)} a ${dataCurta(promo.fim)}`,
                    ].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

function PrecoDaOpcao({ opcao }: { opcao: Opcao }) {
  if (opcao.acao === "baixar" || opcao.acao === "reescrever") {
    return <span className="sug-preco"><s>{money(opcao.precoAtual!)}</s> → <b>{money(opcao.comprador)}</b></span>;
  }
  return (
    <span className="sug-preco">
      {opcao.recebe > opcao.comprador + 0.005 ? (
        <>cliente paga <b>{money(opcao.comprador)}</b> · Meli completa {money(opcao.recebe - opcao.comprador)} · você recebe <b>{money(opcao.recebe)}</b></>
      ) : (
        <b>{money(opcao.comprador)}</b>
      )}
      {opcao.unidades != null && <> · {count(opcao.unidades)} un.</>}
    </span>
  );
}

/* ══ Alertas: abaixo do mínimo primeiro, sem mínimo resumido ══ */

function Alertas({ lista, onLapis, onTabela }: { lista: Sugestao[]; onLapis: (s: Sugestao) => void; onTabela: () => void }) {
  const [abrirSem, setAbrirSem] = React.useState(false);
  const abaixo = lista.filter((s) => s.motivo !== "sem preço mínimo");
  const sem = lista.filter((s) => s.motivo === "sem preço mínimo");
  return (
    <div className="sug-alertas">
      {abaixo.length > 0 && (
        <ul className="sug-lista">
          {abaixo.map((s) => (
            <li key={s.chave} className="sug-item alerta">
              <div className="sug-check" />
              <FotoAnuncio src={s.item.foto} mlb={s.item.mlb} alt="" tamanho={44} className="sug-foto" />
              <div className="sug-corpo">
                <p className="sug-titulo">{s.item.titulo ?? s.item.mlb}</p>
                <p className="sug-id">{s.item.sku ?? "sem SKU"} · {s.item.mlb} · {s.item.tipoAnuncio === "premium" ? "Premium" : "Clássico"} · {contaCurta(s.item.contaNome)}</p>
                <p className="sug-alerta-txt"><AlertTriangle size={14} /> {s.alertas[0] ?? s.motivo}</p>
                {s.tags.length > 0 && <div className="sug-tags">{s.tags.map((t) => <Badge key={t.texto} tone={t.tom}>{t.texto}</Badge>)}</div>}
              </div>
              <div className="sug-ferramentas">
                <button type="button" onClick={() => onLapis(s)} aria-label="Ajustar o mínimo deste item"><Pencil size={16} /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {sem.length > 0 && (
        <div className="sug-sem">
          <button type="button" onClick={() => setAbrirSem(!abrirSem)} aria-expanded={abrirSem}>
            <ChevronDown size={15} className={abrirSem ? "rotate-180" : undefined} />
            {count(sem.length)} anúncios sem mínimo
          </button>
          <Button variant="ghost" onClick={onTabela}>Preencher na tabela</Button>
          {abrirSem && (
            <ul>
              {sem.map((s) => (
                <li key={s.chave}>
                  <span>{s.item.titulo ?? s.item.mlb}</span>
                  <span className="sug-id">{s.item.sku ?? "sem SKU"} · {s.item.mlb} · {s.alertas[0]}</span>
                  <button type="button" onClick={() => onLapis(s)} aria-label="Definir o mínimo"><Pencil size={14} /></button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {!lista.length && <EmptyState title="Nenhum alerta" />}
    </div>
  );
}

/* ══ O lápis ══════════════════════════════════════════════════ */

function Lapis({ alvo, params, ajustes, onAplicar, onFechar }: {
  alvo: Sugestao[];
  params: Parametros;
  ajustes: Map<string, Ajuste>;
  onAplicar: (novos: [string, Ajuste | null][]) => void;
  onFechar: () => void;
}) {
  const um = alvo.length === 1 ? alvo[0] : null;
  const atual = um ? ajustes.get(um.chave) ?? {} : {};
  const [tol, setTol] = React.useState(atual.toleranciaPct == null ? "" : String(atual.toleranciaPct));
  const [minimo, setMinimo] = React.useState(atual.minimo != null ? String(atual.minimo) : "");
  const [preco, setPreco] = React.useState(atual.preco != null ? String(atual.preco) : "");
  const n = (v: string) => (v.trim() === "" ? undefined : Number(v.replace(",", ".")));

  return (
    <Sheet
      title={um ? "Ajustar este item" : `Ajustar ${count(alvo.length)} itens`}
      subtitle={um ? um.item.titulo ?? um.item.mlb : "Vale para os itens marcados nesta aba"}
      onClose={onFechar}
      width="440px"
      footer={
        <>
          {um && ajustes.has(um.chave) && <Button variant="ghost" onClick={() => onAplicar([[um.chave, null]])}>Voltar ao padrão</Button>}
          <Button
            variant="primary"
            className="ml-auto"
            onClick={() =>
              onAplicar(alvo.map((s) => {
                const a: Ajuste = { ...(ajustes.get(s.chave) ?? {}) };
                const t = n(tol);
                if (t != null && Number.isFinite(t)) a.toleranciaPct = t;
                else if (um) delete a.toleranciaPct;
                if (um) {
                  const m = n(minimo);
                  const p = n(preco);
                  if (m != null && m > 0) a.minimo = m; else delete a.minimo;
                  if (p != null && p > 0) a.preco = p; else delete a.preco;
                }
                return [s.chave, a];
              }))
            }
          >
            Recalcular
          </Button>
        </>
      }
    >
      <div className="space-y-4 p-6">
        <Field label="Tolerância abaixo do mínimo (%)" hint={`${params.baseMinimo === "margem" ? "Na margem não há tolerância padrão: só a que você puser aqui." : `Padrão da tabela: ${params.toleranciaPct}%. Parado ou com estoque sobrando soma +${params.toleranciaParadoPct}%.`}`}>
          <Input inputMode="decimal" value={tol} placeholder={params.baseMinimo === "margem" ? "0" : String(params.toleranciaPct)} onChange={(e) => setTol(e.target.value)} />
        </Field>
        {um && (
          <>
            <Field label="Preço mínimo (R$)" hint={um.item.minimo ? `Da ${FONTE[um.item.minimo.fonte]}: ${money(um.item.minimo.valor)}` : "Este item não tem mínimo cadastrado"}>
              <Input inputMode="decimal" value={minimo} placeholder={um.item.minimo ? String(um.item.minimo.valor) : ""} onChange={(e) => setMinimo(e.target.value)} />
            </Field>
            <Field label="Preço da oferta (R$)" hint="Só onde o preço é nosso: entrar na campanha ou baixar o preço dela">
              <Input inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} />
            </Field>
          </>
        )}
      </div>
    </Sheet>
  );
}

/* ══ Regras das sugeridas ══════════════════════════════════════ */

/** Cada campo dentro de uma frase: [antes, depois]. */
const FRASE_PARAM: Partial<Record<keyof Parametros, [string, string]>> = {
  toleranciaPct: ["Aceita até", "% abaixo da tabela"],
  diferencaMinimaPct: ["Só mexe se a diferença passar de", "%"],
  diasParado: ["Sem vender há", "dias"],
  coberturaAltaDias: ["ou com estoque para mais de", "dias"],
  toleranciaParadoPct: ["aceita mais", "% de desconto"],
  coberturaBaixaDias: ["Vale para estoque que dura menos de", "dias"],
  margemMinimaPct: ["Margem mínima de", "%"],
  margemParadoPct: ["aceita", "% de margem"],
  unidadesRelampagoPct: ["Oferece", "% do estoque"],
  listaFora: ["SKUs que nunca entram, separados por vírgula", ""],
};
/* Nestas, os campos já dizem o que a regra faz: a frase de cima sobraria. */
const CAMPOS_EXPLICAM = new Set<CodigoRegra>(["aumento", "tolerancia", "margem", "parado", "parado_custo", "estoque_curto", "relampago", "lista_fora"]);

const SECOES: { titulo: string; sub: string; regras: CodigoRegra[] }[] = [
  { titulo: "Seu preço mínimo", sub: "O menor preço que você aceita em cada anúncio", regras: ["aumento", "tolerancia", "margem"] },
  { titulo: "Campanhas em que você escolhe o preço", sub: "Convites, campanhas no ar e agendadas", regras: ["meta", "baixar", "reescrever"] },
  { titulo: "Produto parado e estoque", sub: "Mais desconto para o que não vende, cuidado com o que acaba", regras: ["parado", "parado_custo", "estoque_curto", "relampago"] },
  { titulo: "O que fica de fora", sub: "Nunca é sugerido", regras: ["pre_acordo", "lista_fora", "abaixo_minimo"] },
  { titulo: "Só avisos", sub: "Aparecem na lista, não mudam a sugestão", regras: ["meli_paga", "concorrente"] },
];

const ONDE_CURTO = { tabela: "regra da tabela", custo: "regra de custo", ambas: "vale sempre" } as const;
const pctBr = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const BASES_ROBO: { value: Parametros["baseMinimo"]; label: string }[] = [
  { value: "preco", label: "Tabela de preço" },
  { value: "margem", label: "Custo e margem" },
  { value: "duas", label: "O maior dos dois" },
];
/** Cada regra do robô numa frase, com o número dentro: [ligada, desligada]. */
function frasesRobo(p: Parametros): Record<CodigoRegra, [string, string]> {
  const liga = (c: CodigoRegra) => !p.regrasDesligadas.includes(c);
  const tol = p.baseMinimo !== "margem" && liga("tolerancia") ? p.toleranciaPct : 0;
  const ate = (c: RegraDePreco) => (p.ateTolerancia.includes(c) && tol > 0 ? `mínimo −${pctBr(tol)}` : "mínimo");
  const m = p.margemMinimaPct;
  const daTabela = p.baseMinimo === "preco";
  return {
    tolerancia: [p.toleranciaPct > 0 ? `Aceita oferta do Meli até ${pctBr(p.toleranciaPct)} abaixo da tabela` : "Tolerância de 0%: só aceita oferta que paga a tabela inteira", "Só aceita oferta que paga a tabela inteira"],
    parado: [`Produto parado há ${p.diasParado} dias ou com estoque sobrando aceita mais ${pctBr(p.toleranciaParadoPct)} de desconto`, "Produto parado tem a mesma tolerância dos outros"],
    margem: daTabela
      ? [m == null ? "Margem mínima não definida: a margem não conta" : `Nunca aceita menos de ${pctBr(m)} de margem, mesmo dentro da tolerância`, "A margem não conta: vale só a tabela"]
      : [m == null ? "Margem mínima não definida" : `O mínimo é o preço que deixa ${pctBr(m)} de margem`, ""],
    parado_custo: [p.margemParadoPct == null ? "Produto parado: margem menor ainda não definida" : `Produto parado aceita ${pctBr(p.margemParadoPct)} de margem no lugar da mínima`, "Produto parado segue a margem mínima"],
    aumento: [`Sobe todos os mínimos em ${pctBr(p.aumentoMinimoPct)}, para sobrar cupom`, "Mínimos sem acréscimo"],
    meta: [`Convite em que você escolhe o preço: entra no ${ate("meta")}`, "Não entra em convite em que você escolhe o preço"],
    baixar: [`Campanha já no ar e mais cara: baixa até o ${ate("baixar")}`, "Não mexe em campanha que já está no ar"],
    reescrever: [`Campanha agendada: acerta o preço para o ${ate("reescrever")} antes de começar`, "Não mexe em campanha agendada"],
    estoque_curto: [`Estoque para menos de ${p.coberturaBaixaDias} dias: vem desmarcado e fica fora do relâmpago`, "Estoque acabando é tratado como os outros"],
    relampago: [`No relâmpago, oferece só ${pctBr(p.unidadesRelampagoPct)} do estoque`, "No relâmpago, oferece todo o estoque que o Meli aceita"],
    pre_acordo: ["Pré-acordo com o comercial do Meli fica de fora", "Pré-acordo entra como as outras"],
    lista_fora: [p.listaFora.length ? `${p.listaFora.length} SKUs nunca são sugeridos` : "Lista de SKUs que nunca entram: vazia", "Lista de SKUs que nunca entram: ignorada"],
    abaixo_minimo: ["Já vende abaixo do mínimo: só avisa, não sugere", "Sugere mesmo já vendendo abaixo do mínimo"],
    meli_paga: ["Marca quando o Meli paga parte do desconto", "Não marca quando o Meli paga parte"],
    concorrente: ["Avisa quando o concorrente do catálogo está mais barato", "Sem aviso de concorrente mais barato"],
  };
}

/** Cada regra na raia em que mexe. A margem, na base de tabela, é trava: fica acesa mesmo fora da raia. */
function mapaRobo(p: Parametros, setP: (p: Parametros) => void, cob: ReturnType<typeof cobertura>): RegraNoMapa[] {
  const liga = (c: CodigoRegra) => !p.regrasDesligadas.includes(c);
  const daTabela = p.baseMinimo === "preco";
  const frase = frasesRobo(p);
  const trava = daTabela && liga("margem") && p.margemMinimaPct != null;
  return REGRAS_DO_ROBO.map((r): RegraNoMapa => {
    const est = estadoDaRegra(r, p, cob);
    const fixa = r.codigo === "margem" && !daTabela;
    const desligada = est.motivo === "desligada" || (r.codigo === "aumento" && !(p.aumentoMinimoPct > 0));
    /* Base que não usa a raia já aparece na raia apagada; aqui só a falta de dado apaga a regra. */
    const semDado = !desligada && (est.motivo?.startsWith("0 de") ?? false);
    return {
      id: r.codigo, onde: r.base, texto: frase[r.codigo][desligada ? 1 : 0],
      ligada: !desligada && !semDado,
      vale: r.codigo === "margem" && trava && !semDado,
      nota: semDado ? `sem efeito: ${est.motivo}` : undefined,
      onVirar: fixa ? undefined : () => setP(virarRegra(p, r.codigo)),
    };
  });
}

/** Um anúncio de mentira: tabela de R$ 100 e custo de R$ 53,80 já com frete. O exemplo roda o robô de verdade nele. */
function itemExemplo(hoje: Date, parado: boolean): ItemBruto {
  const dia = (n: number) => new Date(hoje.getTime() - n * 86_400_000).toISOString();
  return {
    contaId: "exemplo", contaNome: "Exemplo", mlb: "MLB0", sku: "EXEMPLO", titulo: "Exemplo", foto: null,
    tipoAnuncio: "classico", statusAnuncio: "active", estoque: 40, precoCheio: 125,
    minimo: { valor: 100, fonte: "tabela", vigencia: null },
    custo: { mercadoria: 45, embalagem: 1, frete: 7.8, impostoPct: 10 }, comissaoPct: 11.5, margemMinimaPct: null,
    vendas: parado ? { u7: 0, u30: 0, u90: 3, ultimaVenda: dia(40) } : { u7: 4, u30: 15, u90: 45, ultimaVenda: dia(1) },
    catalogo: null, promos: [],
  };
}
const r2 = (n: number) => Math.round(n * 100) / 100;

/** O que o robô faz com o anúncio de exemplo em cada pedido do Meli. */
function cenasRobo(p: Parametros): CenaExemplo[] {
  const hoje = new Date();
  const s = sugerir(itemExemplo(hoje, false), p, {}, hoje);
  if (s.minimo == null || s.minimoEfetivo == null) return [];
  const liga = (c: CodigoRegra) => !p.regrasDesligadas.includes(c);
  const m = s.minimo, piso = s.minimoEfetivo;
  const deCusto = s.fonteMinimo === "custo";
  const tol = p.baseMinimo !== "margem" && liga("tolerancia") ? p.toleranciaPct : 0;
  const nomeMargem = p.margemMinimaPct != null ? `Margem ${pctBr(p.margemMinimaPct)}` : "Trava da margem";
  const travou = (v: number, t: number) => !deCusto && v > r2(m * (1 - t / 100)) + 0.005;
  const sobe = liga("aumento") && p.aumentoMinimoPct > 0;
  const marcas: CenaExemplo["marcas"] = [
    { valor: m, rotulo: deCusto ? "Mínimo pela margem" : sobe ? `Tabela +${pctBr(p.aumentoMinimoPct)}` : "Tabela" },
    ...(Math.abs(piso - m) > 0.005 ? [{ valor: piso, rotulo: travou(piso, tol) ? nomeMargem : `Tabela −${pctBr(tol)}`, trava: travou(piso, tol) }] : []),
  ];
  const faixa = piso < m - 0.005 ? { de: piso, ate: m, rotulo: "tolerância" } : null;
  const alto = r2(Math.max(m, piso) * 1.12), baixo = r2(piso * 0.95);
  const meli = (valor: number) => ({ valor, rotulo: "Meli pede" });
  const ondeTrava = travou(piso, tol) && p.margemMinimaPct != null ? `, onde a margem de ${pctBr(p.margemMinimaPct)} segura` : ", o menor preço que você aceita";
  const cenas: CenaExemplo[] = [{ id: "acima", titulo: "Meli pede mais", pede: meli(alto), marcas, faixa, sai: alto, conta: `O Meli pediu ${money(alto)}, acima do seu mínimo de ${money(m)}.`, resultado: "Aceita o preço do Meli" }];
  if (faixa) {
    const v = r2((piso + m) / 2);
    cenas.push({ id: "meio", titulo: "Pede na tolerância", pede: meli(v), marcas, faixa, sai: v, conta: `O Meli pediu ${money(v)}: abaixo do mínimo de ${money(m)}, mas dentro da tolerância (até ${money(piso)}).`, resultado: "Aceita o preço do Meli" });
  }
  cenas.push({ id: "abaixo", titulo: "Pede menos", pede: meli(baixo), marcas, faixa, sai: null, conta: `O Meli pediu ${money(baixo)}: abaixo de ${money(piso)}${ondeTrava}.`, resultado: "Fica fora" });
  const sp = sugerir(itemExemplo(hoje, true), p, {}, hoje);
  if (sp.minimoEfetivo != null && sp.minimoEfetivo < piso - 0.005) {
    const pp = sp.minimoEfetivo;
    const v = baixo >= pp ? baixo : r2((pp + piso) / 2);
    const trava = travou(pp, tol + (liga("parado") ? p.toleranciaParadoPct : 0));
    cenas.push({
      id: "parado", titulo: "Item parado", pede: meli(v), faixa: { de: pp, ate: m, rotulo: "parado" }, sai: v,
      marcas: [...marcas, { valor: pp, rotulo: trava ? nomeMargem : "Parado", trava }],
      conta: `Produto sem venda há 40 dias. O Meli pediu ${money(v)}: com o desconto de parado, aceita até ${money(pp)}${trava ? " (aí a margem segura)" : ""}.`,
      resultado: "Aceita o preço do Meli",
    });
  }
  if (liga("meta")) {
    const alvo = p.ateTolerancia.includes("meta") ? s.pisoSemGiro ?? m : m;
    cenas.push({ id: "nosso", titulo: "Convite, preço nosso", pede: { valor: alto, rotulo: "Preço de hoje" }, marcas, faixa, sai: alvo, conta: `Convite em que você escolhe o preço. Hoje o anúncio está a ${money(alto)}.`, resultado: `Entra a ${money(alvo)}` });
  }
  return cenas;
}

/** As regras das sugeridas, num painel só delas. A lista muda ao salvar. */
function PainelDoRobo({ params, itens, onAplicar }: {
  params: Parametros;
  itens: ItemBruto[];
  /** Aplica na lista e devolve o erro, se não gravou. */
  onAplicar: (p: Parametros) => Promise<string | null>;
}) {
  const [p, setP] = React.useState<Parametros>(params);
  const [salvando, setSalvando] = React.useState(false);
  const [situacao, setSituacao] = React.useState<{ texto: string; erro?: boolean } | null>(null);
  /* A base também se troca fora daqui: o rascunho acompanha o que está valendo. */
  React.useEffect(() => { setP(params); }, [params]);
  const mexer = (n: Parametros) => { setP(n); setSituacao(null); };
  const cob = React.useMemo(() => cobertura(itens, p), [itens, p]);
  async function salvar() {
    setSalvando(true);
    const erro = await onAplicar(p);
    setSituacao(erro ? { texto: `Aplicado só nesta tela: ${erro}`, erro: true } : { texto: "Salvo para a empresa." });
    setSalvando(false);
  }
  return (
    <PainelRegras
      id="sugeridas"
      titulo="Regras das sugeridas"
      escopo={<>Só as Promoções sugeridas, em todas as contas da empresa. A <Link href="/promocoes/processar">planilha</Link> tem regras próprias, e uma não muda a outra.</>}
      base={<Segmented options={BASES_ROBO} value={p.baseMinimo} onChange={(b) => mexer({ ...p, baseMinimo: b })} />}
      usa={{ tabela: p.baseMinimo !== "margem", custo: p.baseMinimo !== "preco" }}
      regras={mapaRobo(p, mexer, cob)}
      exemplo={<ExemploAnimado cenas={cenasRobo(p)} topo={<div className="prg-ex-topo"><b>Exemplo</b><span>produto com tabela de R$ 100,00 e custo de R$ 53,80 (com frete)</span></div>} />}
      mudou={JSON.stringify(p) !== JSON.stringify(params)}
      salvando={salvando}
      situacao={situacao}
      onSalvar={salvar}
      onDesfazer={() => mexer(params)}
    >
      <Regras p={p} setP={mexer} itens={itens} />
    </PainelRegras>
  );
}

function Regras({ p, setP, itens }: { p: Parametros; setP: (p: Parametros) => void; itens: ItemBruto[] }) {
  const cob = React.useMemo(() => cobertura(itens, p), [itens, p]);
  /* Simulação: cada regra virada, uma por vez, sobre os anúncios da tela. */
  const pSim = React.useDeferredValue(p);
  const efeitos = React.useMemo(() => {
    const hoje = new Date();
    const antes = itens.map((i) => sugerir(i, pSim, {}, hoje));
    return {
      sugeridas: antes.filter((s) => s.recomendada || s.noMinimo.some((o) => o.acao === "reescrever")).length,
      marcadas: antes.filter((s) => s.marcada).length,
      regra: new Map(REGRAS_DO_ROBO.map((r) => [r.codigo, efeitoDaRegra(itens, virarRegra(pSim, r.codigo), antes, hoje)])),
      alvo: new Map(REGRAS_DE_PRECO.map((c) => [c, efeitoDaRegra(itens, virarAlvo(pSim, c), antes, hoje)])),
    };
  }, [itens, pSim]);
  const vazio = (k: keyof Parametros) => k === "margemMinimaPct" || k === "margemParadoPct";
  const campo = (k: keyof Parametros) => {
    if (k === "aumentoMinimoPct") return <div key={k} className="prg-frase"><span>Sobe</span><AumentoPct valor={p.aumentoMinimoPct} onMudar={(n) => setP({ ...p, aumentoMinimoPct: n })} /></div>;
    const [antes, depois] = FRASE_PARAM[k] ?? [k, ""];
    if (k === "listaFora") {
      return <Frase key={k} antes={antes} larga><Input value={p.listaFora.join(", ")} onChange={(e) => setP({ ...p, listaFora: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} /></Frase>;
    }
    return <Frase key={k} antes={antes} depois={depois}><CampoNumero valor={p[k] as number | null} vazio={vazio(k) ? "—" : undefined} onMudar={(n) => setP({ ...p, [k]: n })} /></Frase>;
  };
  const tol = p.baseMinimo !== "margem" && !p.regrasDesligadas.includes("tolerancia") ? p.toleranciaPct : 0;
  const frase = frasesRobo(p);
  const m = p.margemMinimaPct;
  /** Um exemplo com números, onde ajuda. */
  const exemplo = (c: CodigoRegra): string | undefined => {
    switch (c) {
      case "aumento": return p.aumentoMinimoPct > 0 ? `Ex.: mínimo de R$ 100,00 vira ${money(100 * (1 + p.aumentoMinimoPct / 100))}` : undefined;
      case "tolerancia": return p.toleranciaPct > 0 ? `Ex.: tabela de R$ 100,00 → aceita oferta até ${money(100 * (1 - p.toleranciaPct / 100))}` : "Ex.: tabela de R$ 100,00 → só aceita R$ 100,00 ou mais";
      case "margem": return p.baseMinimo === "preco"
        ? "É uma trava: mesmo dentro da tolerância, não vende abaixo dessa margem"
        : "O mínimo é o menor preço que ainda deixa essa margem, depois de custo, frete, comissão e imposto";
      case "parado": return `Ex.: tabela de R$ 100,00 → o parado aceita até ${money(100 * (1 - (tol + p.toleranciaParadoPct) / 100))}`;
      case "parado_custo": return m != null && p.margemParadoPct != null ? `Ex.: no lugar de ${pctBr(m)} de margem, o parado aceita ${pctBr(p.margemParadoPct)}` : undefined;
      case "baixar": case "reescrever": return `Ex.: num preço de R$ 100,00, só mexe se a diferença passar de ${money(p.diferencaMinimaPct)}`;
      case "relampago": return `Ex.: com 40 em estoque, oferece ${Math.floor((40 * p.unidadesRelampagoPct) / 100)}`;
      default: return undefined;
    }
  };

  return (
    <div className="sug-regras">
      <p className="sug-sim-total">Com estas regras: <b>{count(efeitos.sugeridas)}</b> {efeitos.sugeridas === 1 ? "anúncio" : "anúncios"} com sugestão · <b>{count(efeitos.marcadas)}</b> já {efeitos.marcadas === 1 ? "marcado" : "marcados"} para enviar</p>
      <div className="sug-secoes">
        {SECOES.map((sec) => (
          <section key={sec.titulo} className="sug-secao">
            <BlocoCab titulo={sec.titulo}>{sec.sub}</BlocoCab>
            {sec.regras.map((codigo) => {
              const r = REGRAS_DO_ROBO.find((x) => x.codigo === codigo)!;
              const est = estadoDaRegra(r, p, cob);
              const desligada = !est.ligada && (est.motivo === "desligada" || codigo === "aumento");
              const alvo = REGRAS_DE_PRECO.find((c) => c === codigo);
              const temChave = !(codigo === "margem" && p.baseMinimo !== "preco");
              return (
                <Cartao
                  key={codigo}
                  titulo={<>{r.nome}{r.base !== "ambas" && <> <span className={`sug-onde ${r.base}`}>{ONDE_CURTO[r.base]}</span></>}</>}
                  chave={temChave ? <Toggle nome={r.nome} checked={!desligada} onChange={() => setP(virarRegra(p, codigo))} /> : undefined}
                  off={!est.ligada}
                  exemplo={desligada ? undefined : exemplo(codigo)}
                  efeito={itens.length > 0 && (est.ligada || desligada) && <EfeitoNaLista e={efeitos.regra.get(codigo)!} titulo={`Se ${desligada ? "ligar" : "desligar"}`} />}
                >
                  {(desligada || !CAMPOS_EXPLICAM.has(codigo)) && <p className="prg-dt-tx">{frase[codigo][desligada ? 1 : 0]}</p>}
                  {!est.ligada && !desligada && <p className="sug-por">Sem efeito agora: {est.motivo}</p>}
                  {alvo && est.ligada && (
                    <div className="sug-alvo">
                      <p className="prg-perg">Até onde baixa o preço</p>
                      <Segmented
                        options={[{ value: "minimo", label: "Até o mínimo" }, { value: "tol", label: tol > 0 ? `Até o mínimo −${pctBr(tol)}` : "Até o mínimo − tolerância" }]}
                        value={p.ateTolerancia.includes(alvo) ? "tol" : "minimo"}
                        onChange={(v) => { if ((v === "tol") !== p.ateTolerancia.includes(alvo)) setP(virarAlvo(p, alvo)); }}
                      />
                      {p.ateTolerancia.includes(alvo) && tol === 0 && <p className="sug-por">{p.baseMinimo === "margem" ? "Com o mínimo pelo custo não há tolerância" : "A tolerância está em 0%"}</p>}
                      {itens.length > 0 && <EfeitoNaLista e={efeitos.alvo.get(alvo)!} titulo={p.ateTolerancia.includes(alvo) ? "Se parar no mínimo" : "Se usar a tolerância"} />}
                    </div>
                  )}
                  {r.parametros.length > 0 && !desligada && <div className="sug-regra-params">{r.parametros.map(campo)}</div>}
                </Cartao>
              );
            })}
          </section>
        ))}
      </div>
      <p className="sug-cob">
        Dos {count(cob.minimo.total)} anúncios com promoção: {count(cob.minimo.tem)} com preço mínimo ·{" "}
        {count(cob.custo.tem)} com custo · {count(cob.vendas.tem)} com vendas · {count(cob.catalogo.tem)} no catálogo
      </p>
    </div>
  );
}

/** Guarda o texto: "4," e o campo apagado não viram zero no meio da digitação. */
function CampoNumero({ valor, vazio, onMudar }: { valor: number | null; vazio?: string; onMudar: (n: number | null) => void }) {
  const escrito = (v: number | null) => (v == null ? "" : String(v).replace(".", ","));
  const lido = (t: string): number | null => { const n = Number(t.trim().replace(",", ".")); return t.trim() === "" ? (vazio ? null : 0) : Number.isFinite(n) ? n : 0; };
  const [t, setT] = React.useState(escrito(valor));
  React.useEffect(() => { setT((a) => (lido(a) === valor ? a : escrito(valor))); }, [valor]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Input inputMode="decimal" value={t} placeholder={vazio ?? ""} onChange={(e) => { setT(e.target.value); onMudar(lido(e.target.value)); }} />;
}

function EfeitoNaLista({ e, titulo: oque }: { e: EfeitoRegra; titulo: string }) {
  const pl = (n: number, um: string, varios: string) => `${count(n)} ${n === 1 ? um : varios}`;
  const partes = [
    e.entram && pl(e.entram, "entra", "entram"), e.saem && pl(e.saem, "sai", "saem"),
    e.precos && pl(e.precos, "muda de campanha, preço ou unidades", "mudam de campanha, preço ou unidades"), e.marcas && pl(e.marcas, "muda de marcação", "mudam de marcação"),
  ].filter(Boolean);
  const titulo = `${oque}: ${partes.join(" · ") || "nada muda nesta lista"}`;
  if (!e.exemplos.length) return <p className="sug-ef">{titulo}</p>;
  return (
    <details className="sug-ef"><summary>{titulo}</summary>
      <ul>{e.exemplos.map((x, k) => <li key={k}>{x.titulo}<b>{x.antes} → {x.depois}</b></li>)}</ul>
    </details>
  );
}

/* ══ Simulação ════════════════════════════════════════════════ */

function Simulacao({ s, onFechar }: { s: Sugestao; onFechar: () => void }) {
  const [dias, setDias] = React.useState<DiaDoAnuncio[] | null>(null);
  const [erro, setErro] = React.useState<string | null>(null);
  const [preco, setPreco] = React.useState(String(s.recomendada?.recebe ?? s.minimo ?? s.vitrine ?? ""));
  const i = s.item;

  React.useEffect(() => {
    let vivo = true;
    gerizoFetch(`/api/automacoes/simulacao?${new URLSearchParams({ conta: i.contaId, mlb: i.mlb })}`)
      .then(async (r) => {
        const j = await r.json();
        if (!vivo) return;
        if (r.ok) setDias(j.dias);
        else setErro(j.erro ?? "falhou");
      })
      .catch((e) => vivo && setErro(String(e)));
    return () => { vivo = false; };
  }, [i.contaId, i.mlb]);

  const d = React.useMemo(() => (dias ? desempenhoPorPreco(dias) : null), [dias]);
  const p = Number(preco.replace(",", "."));
  const margem = p > 0 ? margemNoPreco(i, p) : null;
  const venc = i.catalogo?.vencedorPreco ?? null;

  /* O que falta: do melhor preço (ou do concorrente) até o mínimo. */
  const alvo = d?.melhor ? (d.melhor.de + d.melhor.ate) / 2 : venc;
  const falta = alvo != null && s.minimo != null ? s.minimo - alvo : null;

  return (
    <Sheet title="Simular preço" subtitle={i.titulo ?? i.mlb} onClose={onFechar} width="560px">
      <div className="sug-sim">
        <div className="sug-sim-calc">
          <Field label="Valor que você recebe (R$)"><Input inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} /></Field>
          <div>
            <span className="label">Margem nesse valor</span>
            <p className="num">{margem == null ? <span className="text-ink-3 text-[14px]">sem custo cadastrado</span> : `${String(margem).replace(".", ",")}%`}</p>
          </div>
          <div>
            <span className="label">Mínimo</span>
            <p className="num">{s.minimo == null ? <span className="text-ink-3 text-[14px]">sem mínimo</span> : money(s.minimo)}</p>
          </div>
        </div>

        <h3>Venda por dia em cada preço · 90 dias</h3>
        {erro && <p className="sug-erro">{erro}</p>}
        {!d && !erro && <Skeleton className="h-28 w-full" />}
        {d && !d.faixas.length && <p className="text-ink-3 text-[14px]">Sem leitura diária de preço neste período.</p>}
        {d && d.faixas.length > 0 && (
          <table className="sug-faixas">
            <thead><tr><th>Preço</th><th>Dias</th><th>Un./dia</th><th>Conversão</th></tr></thead>
            <tbody>
              {d.faixas.map((f) => (
                <tr key={f.de} className={f === d.melhor ? "melhor" : undefined}>
                  <td>{f.de === f.ate ? money(f.de) : `${money(f.de)} a ${money(f.ate)}`}</td>
                  <td>{count(f.dias)}</td>
                  <td><b>{String(f.porDia).replace(".", ",")}</b></td>
                  <td>{f.conversao == null ? "" : `${String(f.conversao).replace(".", ",")}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <h3>O que falta</h3>
        <ul className="sug-falta">
          {venc != null && <li>Vencedor do catálogo: <b>{money(venc)}</b></li>}
          {d?.melhor && <li>Melhor desempenho: <b>{money(d.melhor.de)}</b>{d.melhor.ate !== d.melhor.de ? ` a ${money(d.melhor.ate)}` : ""}, {String(d.melhor.porDia).replace(".", ",")} un./dia</li>}
          {falta != null && falta > 0.005 && <li>O mínimo está <b>{money(falta)}</b> acima desse preço. Uma co-participada em que o Meli paga a diferença fecha a conta sem mexer no mínimo.</li>}
          {falta != null && falta <= 0.005 && <li>O mínimo já cabe abaixo desse preço.</li>}
          {s.opcoes.filter((o) => o.regra === "meli_paga").map((o) => (
            <li key={o.id}>{o.nome}: comprador <b>{money(o.comprador)}</b>, você recebe <b>{money(o.recebe)}</b></li>
          ))}
          {!i.custo && <li>Sem custo cadastrado: margem e piso por custo ficam de fora.</li>}
        </ul>
      </div>
    </Sheet>
  );
}

/* ══ Revisão e envio ══════════════════════════════════════════ */

type Resultado = { mlb: string; ok: boolean; erro?: string; preco?: number | null };

function Revisao({ itens, contas, onFechar }: {
  itens: { s: Sugestao; o: Opcao }[];
  contas: Contexto["contas"];
  onFechar: (enviou: boolean) => void;
}) {
  const [enviando, setEnviando] = React.useState(false);
  const [resultados, setResultados] = React.useState<Resultado[] | null>(null);
  const [erro, setErro] = React.useState<string | null>(null);
  const porConta = React.useMemo(() => {
    const m = new Map<string, { s: Sugestao; o: Opcao }[]>();
    for (const x of itens) m.set(x.s.item.contaId, [...(m.get(x.s.item.contaId) ?? []), x]);
    return m;
  }, [itens]);
  const semEscrita = [...porConta.keys()].filter((id) => !contas.find((c) => c.id === id)?.escrita);
  const baixas = itens.filter((x) => x.o.acao === "baixar").length;
  const abaixo = itens.filter((x) => posicao(x.s, x.o) !== "na_tabela").length;
  const relampagos = itens.filter((x) => x.o.unidades != null).length;
  const titulo = new Map(itens.map((x) => [x.s.item.mlb, x.s.item.titulo ?? x.s.item.mlb]));

  async function enviar() {
    setEnviando(true);
    setErro(null);
    const todos: Resultado[] = [];
    try {
      for (const [conta, lista] of porConta) {
        if (semEscrita.includes(conta)) continue;
        const pedidos: PedidoDeAceite[] = lista.map((x) => x.o.pedido);
        for (let k = 0; k < pedidos.length; k += 300) {
          const r = await gerizoFetch("/api/automacoes/enviar", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ conta, itens: pedidos.slice(k, k + 300), confirmar: true, conferir: true }),
          });
          const j = await r.json();
          if (!r.ok) throw new Error(j.erro ?? "o envio falhou");
          todos.push(...(j.resultados as Resultado[]));
        }
      }
      setResultados(todos);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
      if (todos.length) setResultados(todos);
    } finally {
      setEnviando(false);
    }
  }

  if (resultados) {
    const ok = resultados.filter((r) => r.ok);
    const nao = resultados.filter((r) => !r.ok);
    return (
      <Sheet title="Resultado" onClose={() => onFechar(true)} width="600px" footer={<Button variant="primary" className="ml-auto" onClick={() => onFechar(true)}>Fechar</Button>}>
        <div className="sug-resultado">
          <p className="big">{count(ok.length)} <span>de {count(resultados.length)} entraram</span></p>
          {erro && <p className="sug-erro">{erro}</p>}
          {nao.length > 0 && (
            <ul className="sug-recusas">
              {nao.map((r, k) => <li key={r.mlb + k}><b>{titulo.get(r.mlb) ?? r.mlb}</b><span>{r.erro}</span></li>)}
            </ul>
          )}
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      title={`Revisar ${count(itens.length)} itens`}
      subtitle="Antes de enviar, o sistema relê cada item no Mercado Livre e deixa de fora o que mudou."
      onClose={() => onFechar(false)}
      width="640px"
      footer={
        <>
          <span className="text-[12px] text-ink-3">Nada foi enviado ainda.</span>
          <Button variant="primary" className="ml-auto" onClick={enviar} disabled={enviando || semEscrita.length === porConta.size}>
            {enviando ? "Enviando…" : `Enviar ${count(itens.filter((x) => !semEscrita.includes(x.s.item.contaId)).length)} ao Mercado Livre`}
          </Button>
        </>
      }
    >
      <div className="sug-revisao">
        {erro && <p className="sug-erro">{erro}</p>}
        {abaixo > 0 && (
          <Panel className="border-down/40 bg-down-wash/40 p-3 text-[14px]">
            {count(abaixo)} {abaixo === 1 ? "oferta" : "ofertas"} abaixo da tabela.
          </Panel>
        )}
        {baixas > 0 && (
          <Panel className="border-warn/40 bg-warn-wash/40 p-3 text-[14px]">
            {count(baixas)} {baixas === 1 ? "baixa" : "baixas"} de preço em campanha já ativa: o Meli só deixa o preço descer.
            Para voltar ao preço de antes, só tirando o item da campanha.
          </Panel>
        )}
        {relampagos > 0 && (
          <Panel className="border-warn/40 bg-warn-wash/40 p-3 text-[14px]">
            {count(relampagos)} {relampagos === 1 ? "relâmpago" : "relâmpagos"}: o Meli marca o horário depois do aceite, e depois de começar não dá para tirar.
          </Panel>
        )}
        {semEscrita.map((id) => (
          <Panel key={id} className="border-down/40 bg-down-wash/40 p-3 text-[14px]">
            {contas.find((c) => c.id === id)?.nome}: a conta não autorizou o sistema a alterar promoções (Canais e contas › Permitir alterações). Os itens dela ficam de fora.
          </Panel>
        ))}
        {[...porConta].map(([conta, lista]) => (
          <div key={conta}>
            <h3>{contas.find((c) => c.id === conta)?.nome ?? conta} · {count(lista.length)}</h3>
            <ul>
              {lista.map(({ s, o }) => (
                <li key={s.chave}>
                  <span className="t">{s.item.titulo ?? s.item.mlb}</span>
                  <span className="a">
                    {ACAO[o.acao]} {o.nome} ·{" "}
                    {o.precoAtual != null ? <>{money(o.precoAtual)} → <b>{money(o.comprador)}</b></> : <b>{money(o.comprador)}</b>}
                    {posicao(s, o) !== "na_tabela" && ` · recebe ${money(o.recebe)}, mínimo ${money(s.minimo!)}`}
                    {o.unidades != null && ` · ${count(o.unidades)} un.`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Sheet>
  );
}

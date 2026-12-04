"use client";

import * as React from "react";
import { PageHeader, PageBody } from "@/components/layout/app-shell";
import { useRouter } from "next/navigation";
import { Badge, Button, EmptyState } from "@/components/ui/primitives";
import { Segmented, Input, Field } from "@/components/ui/controls";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { lerOferta, recebeNaFaixa } from "@/lib/planilhas/faixa-comissao";
import { freteMeli, rotuloDaLinha } from "@/lib/precificacao/frete-meli";
import { custoMeliEstimado } from "@/lib/precificacao/regras-canal";
import type { RecebeMeli } from "@/lib/meli/recebe";
import type { LinhaFaixas, TabelaFaixas } from "@/lib/dados/tabela-faixas";

/**
 * Fórmula base do Meli em duas leituras: o preço por faixa de comissão e o
 * que sobra em cada uma. Em cima, o preço final e o "Você recebe" da Central
 * de Promoções dizem a faixa e se a oferta fica dentro do mínimo.
 */

const pc = (f: number) => `${(f * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const n2 = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const data = (iso: string) => iso.split("-").reverse().join("/");
const ler = (s: string) => {
  const v = parseFloat(s.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(v) && v > 0 ? v : null;
};
const minimoDe = (t: number, tol: number) => Math.round(t * (1 - tol) * 100) / 100;

function variacao(l: LinhaFaixas, faixas: number[]) {
  const agora = l.precos[faixas.indexOf(l.cheia)];
  return l.antes && agora ? agora / l.antes - 1 : null;
}

type Entrega = "meli" | "proprio";
type Leitura = "preco" | "comissao" | "envio" | "recebe";
const comissaoDe = (t: number, f: number) => Math.round((t * f + 1e-9) * 100) / 100;

/** Custo de envio do Mercado Livre neste preço, para a lista inteira. Nulo é "não sei". */
function custoEnvio(l: LinhaFaixas, preco: number, entrega: Entrega): number | null {
  if (l.envioProprio && (entrega === "proprio" || !l.envioMeli)) return custoMeliEstimado(preco, null, "flex")?.taxaFixa ?? 0;
  return l.envioLinha == null ? null : freteMeli(preco, l.envioLinha, l.envioReputacao);
}

/** Por que o envio é esse, em três ou quatro palavras. */
function origemEnvio(l: LinhaFaixas, entrega: Entrega): string {
  if (l.envioProprio && (entrega === "proprio" || !l.envioMeli)) return "envio próprio, frete à parte";
  if (l.envioLinha == null) return "sem venda para medir";
  const rep = l.envioReputacao === "verde" ? "" : ` · reputação ${l.envioReputacao}`;
  return `${rotuloDaLinha(l.envioLinha)}, ${l.envioOrigem === "pedidos" ? "dos pedidos" : "peso do cadastro"}${rep}`;
}

type LidoMeli = { tipo: string; entrega: "meli" | "propria"; valores: RecebeMeli[] };

/** Os números do Mercado Livre para um anúncio, em cada preço pedido. */
function useRecebeMeli(mlb: string | null, precos: string, soEnvio = false) {
  const chave = mlb && precos ? `${mlb}|${precos}` : null;
  const [lido, setLido] = React.useState<{ chave: string; dados?: LidoMeli; erro?: string } | null>(null);
  React.useEffect(() => {
    if (!chave || !mlb) return;
    const c = new AbortController();
    // Espera a digitação parar: cada consulta gasta cota do canal.
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/faixas/recebe?${new URLSearchParams({ mlb, precos, ...(soEnvio && { so: "envio" }) })}`, { signal: c.signal });
        const j = await r.json();
        setLido(r.ok ? { chave, dados: j } : { chave, erro: j.erro ?? "falha na consulta" });
      } catch {
        if (!c.signal.aborted) setLido({ chave, erro: "sem conexão" });
      }
    }, 500);
    return () => { clearTimeout(t); c.abort(); };
  }, [chave, mlb, precos, soEnvio]);
  if (!chave) return { carregando: false };
  return lido?.chave === chave ? { carregando: false, dados: lido.dados, erro: lido.erro } : { carregando: true };
}

type Ordem = { col: "nome" | "var" | number; dir: 1 | -1 };
type Modo = "antecipado" | "fluxo";
const NOME_MODO: Record<Modo, string> = { antecipado: "Antecipado", fluxo: "Fluxo" };

/** Sobe a planilha do modo escolhido e recarrega a tela com ela. */
function Importar({ modo, primario }: { modo: Modo; primario?: boolean }) {
  const router = useRouter();
  const ref = React.useRef<HTMLInputElement>(null);
  const [estado, setEstado] = React.useState<{ ocupado?: boolean; msg?: string; erro?: boolean }>({});
  const enviar = async (f: File) => {
    setEstado({ ocupado: true });
    const fd = new FormData();
    fd.set("modo", modo);
    fd.set("arquivo", f);
    try {
      const r = await fetch("/api/faixas/importar", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) return setEstado({ msg: j.erro ?? "Falha ao importar.", erro: true });
      setEstado({ msg: `${j.skus} SKUs importados no ${NOME_MODO[modo]}.` });
      router.refresh();
    } catch {
      setEstado({ msg: "Sem conexão. Tente de novo.", erro: true });
    }
  };
  return (
    <div className="flex flex-col items-center gap-2">
      <input ref={ref} type="file" accept=".xlsx,.xlsm" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) enviar(f); }} />
      <Button variant={primario ? "primary" : "default"} disabled={estado.ocupado} onClick={() => ref.current?.click()}>
        {estado.ocupado ? "Importando…" : `Importar tabela ${NOME_MODO[modo]}`}
      </Button>
      {estado.msg && <p role="status" className={cn("text-[13px]", estado.erro ? "text-down" : "text-ink-2")}>{estado.msg}</p>}
    </div>
  );
}

function SemTabela({ modo }: { modo: Modo }) {
  return (
    <EmptyState
      title={`Esta empresa não tem tabela ${NOME_MODO[modo]}`}
      description="Planilha com o SKU na coluna A e uma coluna por faixa de comissão (20,5%, 19,5%…). Com abas Fluxo e Antecipado, cada importação lê só as do modo."
      action={<Importar modo={modo} primario />}
    />
  );
}

export default function FaixasCliente({ dados, empresa }: { dados: TabelaFaixas | null; empresa: string | null }) {
  const [sel, setSel] = React.useState<LinhaFaixas | null>(null);
  const [busca1, setBusca1] = React.useState("");
  const [preco, setPreco] = React.useState("");
  const [recebe, setRecebe] = React.useState("");
  const [leitura, setLeitura] = React.useState<Leitura>("preco");
  const [mlbEscolhido, setMlbEscolhido] = React.useState<string | null>(null);
  const [entrega, setEntrega] = React.useState<Entrega>("meli");
  const [escopo, setEscopo] = React.useState<"anuncio" | "todos">("anuncio");
  const [busca, setBusca] = React.useState("");
  const [ordem, setOrdem] = React.useState<Ordem>({ col: "var", dir: -1 });
  const [modo, setModo] = React.useState<Modo>(dados && !dados.vigenteDe ? "fluxo" : "antecipado");
  const pr = React.useCallback((l: LinhaFaixas) => (modo === "fluxo" ? l.fluxo : l.precos) ?? [], [modo]);
  /** O que a célula mostra na leitura escolhida. */
  const celula = React.useCallback(
    (l: LinhaFaixas, t: number, f: number): number | null => {
      if (leitura === "preco") return t;
      if (leitura === "comissao") return comissaoDe(t, f);
      const envio = custoEnvio(l, t, entrega);
      if (envio == null || leitura === "envio") return envio;
      return recebeNaFaixa(t, f, envio);
    },
    [leitura, entrega]
  );
  const mlb = modo === "antecipado" && sel?.mlbs.length ? (mlbEscolhido && sel.mlbs.includes(mlbEscolhido) ? mlbEscolhido : sel.mlbs[0]) : null;
  const precoDigitado = ler(preco);
  const precosFaixa = sel && mlb ? pr(sel).filter((v): v is number => v != null).join(",") : "";
  const nasFaixas = useRecebeMeli(mlb, precosFaixa, true);
  const naOferta = useRecebeMeli(mlb, precoDigitado ? String(precoDigitado) : "");
  const temTabela = modo === "fluxo" ? !!dados?.fluxoDe : !!dados?.vigenteDe;

  const linhas = React.useMemo(() => {
    if (!dados) return [];
    const q = busca.trim().toLowerCase();
    const val = (l: LinhaFaixas): number | null => {
      if (ordem.col === "var") return modo === "fluxo" ? null : variacao(l, dados.faixas);
      if (ordem.col === "nome") return null;
      const v = pr(l)[ordem.col];
      return v == null ? null : celula(l, v, dados.faixas[ordem.col]);
    };
    return dados.linhas
      .filter((l) => pr(l).some((v) => v != null) && (escopo === "todos" || l.mlbs.length > 0) && (!q || l.chave.toLowerCase().includes(q) || (l.titulo ?? "").toLowerCase().includes(q)))
      .sort((a, b) =>
        ordem.col === "nome"
          ? (a.titulo ?? a.chave).localeCompare(b.titulo ?? b.chave) * ordem.dir
          : ((val(a) ?? -Infinity) - (val(b) ?? -Infinity)) * ordem.dir
      );
  }, [dados, busca, escopo, ordem, celula, modo, pr]);

  if (!dados) {
    return (
      <>
        <PageHeader title="Tabela por faixa" />
        <PageBody>{empresa ? <SemTabela modo="antecipado" /> : <EmptyState title="Nenhuma empresa selecionada" />}</PageBody>
      </>
    );
  }

  const p = ler(preco);
  const r = ler(recebe);
  const doisEnvios = modo === "antecipado" && dados.linhas.some((l) => l.envioMeli) && dados.linhas.some((l) => l.envioProprio);
  const oferta = naOferta.dados?.valores[0] ?? null;
  // O canal manda; a estimativa só entra quando ele não respondeu (anúncio sem conta, API fora).
  const envioOferta = oferta?.envio ?? (sel && p && !naOferta.carregando ? custoEnvio(sel, p, entrega) : null);
  const comMeli = modo === "antecipado";
  // Sem saber o envio, o "Você recebe" não diz a comissão: melhor pedir do que errar a faixa.
  const faltaEnvio = !!sel && !!p && !!r && envioOferta == null;
  const leituraOferta = sel && p && !faltaEnvio ? lerOferta(Object.fromEntries(dados.faixas.map((f, i) => [f, pr(sel)[i]]).filter(([, v]) => v != null)), p, r, sel.cheia, dados.tolerancia, envioOferta ?? 0) : null;

  const escolher = (l: LinhaFaixas) => {
    setSel(l);
    setBusca1(l.chave);
    setMlbEscolhido(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const ordenar = (col: Ordem["col"]) => setOrdem((o) => ({ col, dir: o.col === col && o.dir === -1 ? 1 : -1 }));
  const seta = (col: Ordem["col"]) => (ordem.col === col ? (ordem.dir === -1 ? " ↓" : " ↑") : "");

  return (
    <>
      <PageHeader
        title="Tabela por faixa"
        badge={temTabela ? <Badge>{`${NOME_MODO[modo]} de ${data((modo === "fluxo" ? dados.fluxoDe : dados.vigenteDe)!)}`}</Badge> : undefined}
        actions={
          <Segmented
            options={[{ value: "antecipado", label: "Antecipado" }, { value: "fluxo", label: "Fluxo" }]}
            value={modo}
            onChange={(m) => { setModo(m); if (m === "fluxo") { setLeitura("preco"); setRecebe(""); } if (m === "fluxo" && ordem.col === "var") setOrdem({ col: "nome", dir: 1 }); }}
          />
        }
      />
      <PageBody>
        {!temTabela ? <SemTabela modo={modo} /> : <>
        {doisEnvios && <Segmented options={[{ value: "meli", label: "Envio do Meli" }, { value: "proprio", label: "Envio próprio" }]} value={entrega} onChange={setEntrega} />}
        <section className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-r2 border border-line bg-panel p-4">
            <Field label="Produto">
              <Input
                list="faixas-produtos"
                value={busca1}
                placeholder="SKU ou nome"
                className="h-11"
                onChange={(e) => {
                  setBusca1(e.target.value);
                  const l = dados.linhas.find((x) => x.chave === e.target.value.trim().toUpperCase());
                  if (l) { setSel(l); setMlbEscolhido(null); }
                }}
              />
            </Field>
            <datalist id="faixas-produtos">
              {dados.linhas.filter((l) => l.titulo).map((l) => <option key={l.chave} value={l.chave}>{l.titulo}</option>)}
            </datalist>
            {sel && (
              <p className="mt-3 font-semibold">
                {sel.titulo ?? sel.chave}
                <span className="block text-[12.5px] font-normal text-ink-3">
                  {sel.chave} · {sel.tipo ?? "sem anúncio"} {pc(sel.cheia)} · {sel.mlbs.length} anúncio{sel.mlbs.length === 1 ? "" : "s"}
                </span>
                {comMeli && <span className="block text-[12.5px] font-normal text-ink-3">Envio: {nasFaixas.carregando ? "lendo no Mercado Livre…" : nasFaixas.dados ? (nasFaixas.dados.entrega === "propria" ? "próprio, frete à parte · do Mercado Livre" : "valor do Mercado Livre") : `${origemEnvio(sel, entrega)} · estimativa`}</span>}
              </p>
            )}
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Field label="Preço final">
                <Input inputMode="decimal" className="h-11" value={preco} onChange={(e) => setPreco(e.target.value)} />
              </Field>
              {comMeli && (
                <Field label="Você recebe na oferta">
                  <Input inputMode="decimal" className="h-11" value={recebe} onChange={(e) => setRecebe(e.target.value)} />
                </Field>
              )}
            </div>
            {sel && !p && r && <p className="mt-4 text-[13px] text-ink-3">Falta o preço final.</p>}
            {mlb && p && (
              <div className="mt-4 rounded-r1 border border-line bg-panel-2 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b className="text-[14px]">Você recebe (Mercado Livre)</b>
                  {sel!.mlbs.length > 1 ? (
                    <select aria-label="Anúncio" value={mlb} onChange={(e) => setMlbEscolhido(e.target.value)} className="num h-11 rounded-r1 border border-line bg-panel px-2 text-[13px] text-ink">
                      {sel!.mlbs.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  ) : <span className="num text-[13px] text-ink-3">{mlb}</span>}
                </div>
                {oferta ? (
                  <dl className="num mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-[14px]">
                    <dt>Preço</dt><dd className="text-right">{money(oferta.preco)}</dd>
                    <dt className="text-ink-2">Tarifa de venda <span className="text-ink-3">· {naOferta.dados!.tipo}{oferta.pct != null && ` ${oferta.pct.toLocaleString("pt-BR")}%`}</span></dt><dd className="text-right">−{money(oferta.tarifa)}</dd>
                    <dt className="text-ink-2">Custo de envio{naOferta.dados!.entrega === "propria" && <span className="text-ink-3"> · próprio, à parte</span>}</dt><dd className="text-right">−{money(oferta.envio)}</dd>
                    <dt className="border-t border-line pt-1.5 font-semibold">Você recebe</dt><dd className="border-t border-line pt-1.5 text-right text-[18px] font-semibold">{money(oferta.recebe)}</dd>
                  </dl>
                ) : (
                  <p role="status" className="mt-2 text-[13px] text-ink-3">{naOferta.carregando ? "Lendo no Mercado Livre…" : naOferta.erro}</p>
                )}
              </div>
            )}
            {sel && faltaEnvio && <p className="mt-4 text-[13px] text-ink-3">{naOferta.carregando ? "Lendo no Mercado Livre…" : `Falta o envio: ${naOferta.erro ?? origemEnvio(sel, entrega)}.`}</p>}
            {leituraOferta && (
              <>
                <div className="mt-4 flex flex-wrap items-baseline gap-3">
                  <b className="num text-[52px] font-semibold leading-none">{pc(leituraOferta.faixa)}</b>
                  {leituraOferta.minimo == null ? (
                    <Badge tone="down">sem preço nesta faixa</Badge>
                  ) : leituraOferta.dentro ? (
                    <Badge tone="up">Dentro</Badge>
                  ) : (
                    <Badge tone="down">{`Fora · faltam ${money(leituraOferta.minimo - p!)}`}</Badge>
                  )}
                </div>
                <p className="num mt-2 text-[13px] text-ink-2">
                  {leituraOferta.efetiva == null ? "alíquota cheia" : `comissão efetiva ${pc(leituraOferta.efetiva)}`}
                  {leituraOferta.tabela != null && ` · tabela ${money(leituraOferta.tabela)} · mínimo − tolerância ${money(leituraOferta.minimo!)}`}
                </p>
              </>
            )}
          </div>

          {sel && (
            <div className="max-w-full overflow-x-auto rounded-r2 border border-line bg-panel">
              <table className="num w-full border-separate border-spacing-0 text-[13.5px]">
                <thead>
                  <tr className="text-[12px] text-ink-3">
                    {(comMeli ? ["Faixa", "Preço", "Comissão", "Custo de envio", "Você recebe (Mercado Livre)", "Mínimo − tolerância"] : ["Faixa", "Preço", "Mínimo − tolerância"]).map((t, i) => (
                      <th key={t} scope="col" className={cn("border-b border-line bg-panel-2 px-3 py-2 font-medium", i ? "text-right" : "text-left")}>{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {dados.faixas.map((f, i) => {
                    const t = pr(sel)[i];
                    const doCanal = t == null ? undefined : nasFaixas.dados?.valores.find((x) => x.preco === t);
                    const envio = t == null ? null : doCanal ? doCanal.envio : nasFaixas.carregando ? null : custoEnvio(sel, t, entrega);
                    return (
                      <tr key={f} className={cn(leituraOferta?.faixa === f && "bg-brand-wash font-semibold")}>
                        <td className={cn("border-b border-line px-3 py-1.5", f === sel.cheia && "font-bold")}>
                          {pc(f)}{f === sel.cheia && <span className="ml-1 text-[12px] font-normal text-ink-3">cheia</span>}
                        </td>
                        <td className="border-b border-line px-3 py-1.5 text-right">{t == null ? "—" : money(t)}</td>
                        {comMeli && <>
                        <td className="border-b border-line px-3 py-1.5 text-right text-ink-2">{t == null ? "—" : money(comissaoDe(t, f))}</td>
                        <td className="border-b border-line px-3 py-1.5 text-right text-ink-2">{envio == null ? "—" : money(envio)}</td>
                        <td className="border-b border-line px-3 py-1.5 text-right font-semibold">{t == null || envio == null ? "—" : money(recebeNaFaixa(t, f, envio))}</td>
                        </>}
                        <td className="border-b border-line px-3 py-1.5 text-right">{t == null ? "—" : money(minimoDe(t, dados.tolerancia))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar SKU ou nome" className="h-11 max-w-[320px]" />
          {comMeli && <Segmented options={[{ value: "preco", label: "Preço" }, { value: "comissao", label: "Comissão" }, { value: "envio", label: "Custo de envio" }, { value: "recebe", label: "Você recebe (Mercado Livre)" }]} value={leitura} onChange={setLeitura} />}
          <Segmented options={[{ value: "anuncio", label: "Com anúncio" }, { value: "todos", label: "Todos" }]} value={escopo} onChange={setEscopo} />
        </div>

        <div className="max-h-[70vh] max-w-full overflow-auto rounded-r2 border border-line bg-panel" role="region" aria-label="Tabela por faixa de comissão" tabIndex={0}>
          <table className="num w-full border-separate border-spacing-0 text-[13px]">
            <thead>
              <tr className="text-[12px] text-ink-3">
                <th scope="col" className="sticky left-0 top-0 z-20 min-w-[150px] max-w-[150px] border-b border-line bg-panel-2 px-3 text-left font-medium md:min-w-[240px] md:max-w-[240px]">
                  <button type="button" className="min-h-11" onClick={() => ordenar("nome")}>Produto · {linhas.length}{seta("nome")}</button>
                </th>
                {modo === "antecipado" && <th scope="col" className="sticky top-0 z-10 border-b border-line bg-panel-2 px-3 text-right font-medium whitespace-nowrap">
                  <button type="button" className="min-h-11" onClick={() => ordenar("var")}>{dados.anterior ? `vs ${data(dados.anterior).slice(0, 5)}` : "variação"}{seta("var")}</button>
                </th>}
                {dados.faixas.map((f, i) => (
                  <th key={f} scope="col" className="sticky top-0 z-10 border-b border-line bg-panel-2 px-3 text-right font-medium whitespace-nowrap">
                    <button type="button" className="min-h-11" onClick={() => ordenar(i)}>{pc(f)}{seta(i)}</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {linhas.slice(0, 400).map((l) => {
                const v = variacao(l, dados.faixas);
                const ativo = sel?.chave === l.chave;
                return (
                  <tr key={l.chave} onClick={() => escolher(l)} className="group cursor-pointer">
                    <td className={cn("sticky left-0 z-[1] min-w-[150px] max-w-[150px] border-b border-line px-3 py-2 font-sans md:min-w-[240px] md:max-w-[240px]", ativo ? "bg-brand-wash" : "bg-panel group-hover:bg-panel-2")}>
                      {l.titulo ?? <span className="text-ink-3">sem cadastro</span>}
                      <span className="block text-[12px] text-ink-3">{l.chave}</span>
                      {(leitura === "envio" || leitura === "recebe") && <span className="block text-[12px] text-ink-3">{origemEnvio(l, entrega)}</span>}
                    </td>
                    {modo === "antecipado" && <td className={cn("border-b border-line px-3 text-right whitespace-nowrap", ativo && "bg-brand-wash", v != null && v > 0.001 && "text-down", v != null && v < -0.001 && "text-up")}>
                      {v == null ? <span className="text-ink-3">{dados.anterior ? "nova" : "—"}</span> : `${v > 0 ? "+" : ""}${(v * 100).toFixed(1).replace(".", ",")}%`}
                    </td>}
                    {dados.faixas.map((f, i) => {
                      const t = pr(l)[i];
                      const valor = t == null ? null : celula(l, t, f);
                      return (
                        <td key={f} className={cn("border-b border-line px-3 text-right whitespace-nowrap", ativo && "bg-brand-wash", f === l.cheia && "font-bold")}>
                          {valor == null ? <span className="text-ink-3">—</span> : n2(valor)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {linhas.length > 400 && <p className="px-3 py-2 text-[12.5px] text-ink-3">400 de {linhas.length} · use a busca</p>}
        </div>
        <div className="flex justify-start"><Importar modo={modo} /></div>
        </>}
      </PageBody>
    </>
  );
}

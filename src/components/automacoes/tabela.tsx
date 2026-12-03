"use client";

import * as React from "react";
import { gerizoFetch } from "@/lib/demo/runtime";
import { Button, EmptyState } from "@/components/ui/primitives";
import { Field, Input, Segmented, Sheet } from "@/components/ui/controls";
import { count, money } from "@/lib/format";
import {
  comissaoUsada,
  custoDaLinha,
  faltaNaLinha,
  minimosDaLinha,
  type BaseMinimo,
  type Falta,
  type LinhaTabela,
  type Parametros,
  type TabelaPromocao,
} from "@/lib/planilhas/sugestoes-promocao";

/**
 * A tabela que manda no mínimo das sugestões: ver e preencher.
 *
 * Preço vai para `preco_minimo`; custo e margem, para o mesmo cadastro da
 * tela Custos. Frete e comissão medidos vêm dos últimos 30 dias e não se
 * digitam — só o frete, e só quando não houve venda para medir.
 */

type Campo = "classico" | "premium" | "mercadoria" | "embalagem" | "impostoPct" | "freteCadastro" | "margemMinimaPct";
export type FiltroTabela = "todos" | Falta;

const PRECO: Campo[] = ["classico", "premium"];
/** Nome de cada campo no cadastro de custos (`/api/custos`). */
const NO_CADASTRO = {
  mercadoria: "custoMercadoria",
  embalagem: "embalagem",
  impostoPct: "aliquotaImpostos",
  freteCadastro: "freteUnitario",
  margemMinimaPct: "margemMinimaPct",
} as const;
const TETO: Partial<Record<Campo, number>> = { impostoPct: 100, margemMinimaPct: 60 };

export const ROTULO_FALTA: Record<Falta, string> = { preco: "Sem preço", custo: "Sem custo", margem: "Sem margem", tudo: "Sem preço e sem custo" };

/** "1.234,56" ou "1234.56". Vazio é nulo; texto que não é número é NaN. */
export function lerNumero(v: string): number | null {
  const s = v.trim().replace(/^R\$\s*/, "");
  if (!s) return null;
  return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
}
const escrever = (v: number | null) => (v == null ? "" : String(v).replace(".", ","));
const pct = (v: number | null | undefined) => (v == null ? "—" : `${String(v).replace(".", ",")}%`);
const chave = (l: LinhaTabela, c: Campo) => `${l.sku.toUpperCase()}|${c}`;
const invalido = (c: Campo, texto: string) => {
  const n = lerNumero(texto);
  if (n == null) return false;
  return !Number.isFinite(n) || n < 0 || (PRECO.includes(c) && n < 0.01) || n > (TETO[c] ?? 1_000_000);
};

export function TabelaSheet({ tabela, params, filtroInicial, vistaInicial, onParams, onSalvo, onFechar }: {
  tabela: TabelaPromocao;
  params: Parametros;
  filtroInicial: FiltroTabela;
  vistaInicial: "preco" | "margem";
  onParams: (p: Parametros) => Promise<string | null>;
  /** Relê a tabela depois de gravar. */
  onSalvo: () => Promise<void>;
  onFechar: () => void;
}) {
  const [vista, setVista] = React.useState<"preco" | "margem">(vistaInicial);
  const [filtro, setFiltro] = React.useState<FiltroTabela>(filtroInicial);
  const [busca, setBusca] = React.useState("");
  const [edicoes, setEdicoes] = React.useState<Map<string, string>>(new Map());
  const [padrao, setPadrao] = React.useState(escrever(params.margemMinimaPct));
  const [ordem, setOrdem] = React.useState<{ col: string; desc: boolean }>({ col: "vendas", desc: true });
  const [salvando, setSalvando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  const [ok, setOk] = React.useState<string | null>(null);

  const padraoMudou = padrao.trim() !== escrever(params.margemMinimaPct);
  const padraoNum = lerNumero(padrao);
  const padraoInvalido = padraoNum != null && (!Number.isFinite(padraoNum) || padraoNum < -50 || padraoNum > 90);
  const pVivo: Parametros = padraoInvalido ? params : { ...params, margemMinimaPct: padraoNum };

  /** A linha com o que está digitado: o mínimo se recalcula antes de salvar. */
  const viva = (l: LinhaTabela): LinhaTabela => {
    const n: LinhaTabela = { ...l };
    for (const c of [...PRECO, ...(Object.keys(NO_CADASTRO) as Campo[])]) {
      const t = edicoes.get(chave(l, c));
      if (t != null && !invalido(c, t)) n[c] = lerNumero(t);
    }
    return n;
  };

  const contagem = React.useMemo(() => {
    const m: Record<Falta, number> = { preco: 0, custo: 0, margem: 0, tudo: 0 };
    for (const l of tabela.linhas) for (const f of faltaNaLinha(l, params)) m[f]++;
    return m;
  }, [tabela, params]);

  const valorDe = (l: LinhaTabela, col: string): string | number | null => {
    const m = minimosDaLinha(l, pVivo);
    switch (col) {
      case "sku": return l.sku;
      case "vendas": return l.unidades30;
      case "hojeCl": return l.tipos.classico?.preco ?? null;
      case "hojePr": return l.tipos.premium?.preco ?? null;
      case "comissao": return Math.max(...Object.values(l.tipos).map((t) => t?.comissao30 ?? t?.comissao ?? 0), 0);
      case "frete": return l.frete30 ?? l.freteCadastro;
      case "minCl": return m.classico.vale;
      case "minPr": return m.premium.vale;
      case "margem30": return l.margem30;
      case "ads": return l.adsPct;
      default: return l[col as Campo] as number | null;
    }
  };

  /* Filtro e ordem pelo que está gravado: a linha não some nem pula enquanto se digita. */
  const termo = busca.trim().toLowerCase();
  const linhas = tabela.linhas
    .filter((l) => filtro === "todos" || faltaNaLinha(l, params).includes(filtro))
    .filter((l) => !termo || l.sku.toLowerCase().includes(termo) || l.titulo.toLowerCase().includes(termo))
    .sort((a, b) => {
      const x = valorDe(a, ordem.col);
      const y = valorDe(b, ordem.col);
      if (x == null || y == null) return x == null && y == null ? 0 : x == null ? 1 : -1;
      const d = typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number);
      return ordem.desc ? -d : d;
    });

  const temErro = padraoInvalido || [...edicoes].some(([k, t]) => invalido(k.split("|").pop() as Campo, t));
  const mudancas = edicoes.size + (padraoMudou ? 1 : 0);

  async function gravar(url: string, corpo: unknown) {
    const r = await gerizoFetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro ?? "não consegui gravar");
  }

  async function salvar() {
    setSalvando(true);
    setErro(null);
    setOk(null);
    try {
      const precos: { sku: string; tipo: string; preco: number | null }[] = [];
      const custos = new Map<string, Record<string, unknown>>();
      for (const l of tabela.linhas) {
        for (const c of PRECO) {
          const t = edicoes.get(chave(l, c));
          if (t != null) precos.push({ sku: l.sku, tipo: c, preco: lerNumero(t) });
        }
        for (const [c, nome] of Object.entries(NO_CADASTRO)) {
          const t = edicoes.get(chave(l, c as Campo));
          if (t == null || !l.produtoId) continue;
          custos.set(l.produtoId, { ...(custos.get(l.produtoId) ?? { produtoId: l.produtoId }), [nome]: lerNumero(t) });
        }
      }
      if (padraoMudou) {
        const falha = await onParams({ ...params, margemMinimaPct: padraoNum });
        if (falha) throw new Error(falha);
      }
      if (precos.length) await gravar("/api/automacoes/tabela", { precos });
      const lista = [...custos.values()];
      for (let i = 0; i < lista.length; i += 500) await gravar("/api/custos", { edicoes: lista.slice(i, i + 500) });
      await onSalvo();
      setEdicoes(new Map());
      setOk("Gravado. As sugestões já usam estes valores.");
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setSalvando(false);
    }
  }

  const celula = (l: LinhaTabela, c: Campo, rotulo: string, dica?: string) => {
    const k = chave(l, c);
    const gravado = escrever(l[c]);
    const texto = edicoes.get(k) ?? gravado;
    const vazio = !texto.trim() || ((c === "mercadoria" || c === "freteCadastro") && lerNumero(texto) === 0);
    const semProduto = !PRECO.includes(c) && !l.produtoId;
    return (
      <input
        className={`sug-cel${edicoes.has(k) ? " mudou" : ""}${invalido(c, texto) ? " ruim" : vazio && !dica ? " falta" : ""}`}
        inputMode="decimal"
        aria-label={`${rotulo} de ${l.sku}`}
        aria-invalid={invalido(c, texto) || undefined}
        value={texto}
        placeholder={semProduto ? "sem produto" : dica}
        disabled={semProduto}
        onChange={(e) =>
          setEdicoes((m) => {
            const n = new Map(m);
            if (e.target.value === gravado) n.delete(k);
            else n.set(k, e.target.value);
            return n;
          })
        }
      />
    );
  };

  const th = (col: string, rotulo: string) => (
    <th key={col} aria-sort={ordem.col === col ? (ordem.desc ? "descending" : "ascending") : undefined}>
      <button type="button" onClick={() => setOrdem((o) => ({ col, desc: o.col === col ? !o.desc : true }))}>
        {rotulo}{ordem.col === col ? (ordem.desc ? " ↓" : " ↑") : ""}
      </button>
    </th>
  );

  /** O mínimo que vale e, quando há as duas contas, a que perdeu. */
  const minimo = (l: LinhaTabela, tipo: "classico" | "premium") => {
    if (!l.tipos[tipo]) return <span className="sug-nd">não anuncia</span>;
    const m = minimosDaLinha(l, pVivo)[tipo];
    if (m.vale == null) {
      const motivo = params.baseMinimo === "preco" ? "sem preço" : !custoDaLinha(l) ? "sem custo" : "sem margem";
      return <span className="sug-nd ruim">{motivo}</span>;
    }
    const outro = m.vale === m.tabela ? m.margem : m.tabela;
    return (
      <>
        <b>{money(m.vale)}</b>
        {params.baseMinimo === "duas" && (
          <span className="sug-sub">{m.vale === m.tabela ? "tabela" : "margem"}{outro != null && outro !== m.vale ? ` · ${m.vale === m.tabela ? "margem" : "tabela"} ${money(outro)}` : ""}</span>
        )}
      </>
    );
  };

  const data = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const FILTROS: FiltroTabela[] = ["todos", "preco", "custo", "margem", "tudo"];

  return (
    <Sheet
      title="Tabela das promoções"
      subtitle={`${tabela.vigencia ? `Preços de ${data(tabela.vigencia)}` : "Sem tabela de preço"} · custos medidos de ${data(tabela.inicio)} a ${data(tabela.fim)}`}
      onClose={() => { if (!mudancas || window.confirm("Fechar sem salvar o que você digitou?")) onFechar(); }}
      width="1240px"
      footer={
        <>
          <span className="text-[13px] text-ink-3" role="status">
            {temErro ? "Há valor inválido" : mudancas ? `${count(mudancas)} ${mudancas === 1 ? "alteração" : "alterações"} por salvar` : ok ?? ""}
          </span>
          {erro && <span className="sug-erro" role="alert">{erro}</span>}
          <Button variant="primary" className="ml-auto" disabled={!mudancas || temErro || salvando} onClick={salvar}>
            {salvando ? "Salvando…" : "Salvar"}
          </Button>
        </>
      }
    >
      <div className="sug-tab">
        <div className="sug-tab-topo">
          <Segmented
            options={[{ value: "preco", label: "Preço" }, { value: "margem", label: "Custo e margem" }]}
            value={vista}
            onChange={setVista}
          />
          <Input placeholder="SKU ou produto" aria-label="Buscar SKU ou produto" value={busca} onChange={(e) => setBusca(e.target.value)} />
          {vista === "margem" && (
            <Field label="Margem mínima padrão (%)">
              <Input inputMode="decimal" value={padrao} placeholder="sem padrão" aria-invalid={padraoInvalido || undefined} onChange={(e) => setPadrao(e.target.value)} />
            </Field>
          )}
        </div>
        <div className="sug-chips" role="group" aria-label="Filtrar pelo que falta">
          {FILTROS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filtro === f}
              onClick={() => { setFiltro(f); if (f === "preco") setVista("preco"); if (f === "custo" || f === "margem") setVista("margem"); }}
            >
              {f === "todos" ? "Todos" : ROTULO_FALTA[f]} <span>{count(f === "todos" ? tabela.linhas.length : contagem[f])}</span>
            </button>
          ))}
        </div>
        {tabela.semSku > 0 && <p className="sug-nd">{count(tabela.semSku)} anúncios ativos sem SKU ficam de fora: preencha o SKU no Mercado Livre</p>}

        {!linhas.length ? (
          <EmptyState title="Nenhum SKU aqui" />
        ) : (
          <div className="sug-tab-quadro">
            <table>
              <thead>
                <tr>
                  {th("sku", "Produto")}
                  {th("vendas", "Vendas 30 d")}
                  {vista === "preco" ? (
                    <>
                      {th("hojeCl", "Cheio Clássico")}
                      {th("classico", "Mínimo Clássico")}
                      {th("hojePr", "Cheio Premium")}
                      {th("premium", "Mínimo Premium")}
                    </>
                  ) : (
                    <>
                      {th("mercadoria", "Custo")}
                      {th("embalagem", "Embalagem")}
                      {th("impostoPct", "Imposto %")}
                      {th("frete", "Frete 30 d")}
                      {th("comissao", "Comissão")}
                      {th("ads", "Ads 30 d")}
                      {th("margem30", "Margem 30 d")}
                      {th("margemMinimaPct", "Margem mín. %")}
                    </>
                  )}
                  {th("minCl", "Vale Clássico")}
                  {th("minPr", "Vale Premium")}
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => {
                  const v = viva(l);
                  return (
                    <tr key={l.sku.toUpperCase()}>
                      <th scope="row">
                        <span className="sug-tab-sku">{l.sku}</span>
                        <span className="sug-tab-nome">{l.titulo}</span>
                      </th>
                      <td>{count(l.unidades30)}</td>
                      {vista === "preco" ? (
                        <>
                          <td>{l.tipos.classico?.preco == null ? "—" : money(l.tipos.classico.preco)}</td>
                          <td>{l.tipos.classico || l.classico != null ? celula(l, "classico", "Mínimo Clássico") : <span className="sug-nd">não anuncia</span>}</td>
                          <td>{l.tipos.premium?.preco == null ? "—" : money(l.tipos.premium.preco)}</td>
                          <td>{l.tipos.premium || l.premium != null ? celula(l, "premium", "Mínimo Premium") : <span className="sug-nd">não anuncia</span>}</td>
                        </>
                      ) : (
                        <>
                          <td>{celula(l, "mercadoria", "Custo")}</td>
                          <td>{celula(l, "embalagem", "Embalagem")}</td>
                          <td>{celula(l, "impostoPct", "Imposto")}</td>
                          <td>{l.frete30 != null ? <>{money(l.frete30)}<span className="sug-sub">medido</span></> : celula(l, "freteCadastro", "Frete")}</td>
                          <td>
                            {(["classico", "premium"] as const).filter((t) => l.tipos[t]).map((t) => {
                              const x = l.tipos[t]!;
                              const usa = comissaoUsada(t, x.comissao, x.comissao30);
                              return (
                                <span key={t} className="sug-com">
                                  {t === "classico" ? "CL" : "PR"} {pct(x.comissao30 ?? usa)}
                                  {x.comissao30 != null && usa > x.comissao30 + 0.05 && <i> usa {pct(usa)}</i>}
                                </span>
                              );
                            })}
                          </td>
                          <td>{pct(l.adsPct)}</td>
                          <td className={l.margem30 != null && l.margem30 < 0 ? "ruim" : undefined}>{l.margem30 == null ? <span className="sug-nd">{l.unidades30 ? "custo incompleto" : "sem venda"}</span> : pct(l.margem30)}</td>
                          <td>{celula(l, "margemMinimaPct", "Margem mínima", padraoNum != null && !padraoInvalido ? `padrão ${escrever(padraoNum)}` : undefined)}</td>
                        </>
                      )}
                      <td>{minimo(v, "classico")}</td>
                      <td>{minimo(v, "premium")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Sheet>
  );
}

/* ══ A escolha, e o que falta, à vista no painel ══════════════ */

export function EscolhaDaBase({ params, tabela, erro, onBase, onAbrir, children }: {
  params: Parametros;
  tabela: TabelaPromocao | null;
  erro: string | null;
  onBase: (b: BaseMinimo) => void;
  onAbrir: (f: FiltroTabela, vista: "preco" | "margem") => void;
  children?: React.ReactNode;
}) {
  const b = params.baseMinimo;
  const vista = b === "margem" ? "margem" : "preco";
  const n = React.useMemo(() => {
    const m: Record<Falta, number> = { preco: 0, custo: 0, margem: 0, tudo: 0 };
    for (const l of tabela?.linhas ?? []) for (const f of faltaNaLinha(l, params)) m[f]++;
    return m;
  }, [tabela, params]);
  return (
    <div className="sug-base">
      <div className="sug-base-linha">
        <span className="sug-base-rot">Mínimo por</span>
        <Segmented
          options={[
            { value: "preco", label: "Tabela de preço" },
            { value: "margem", label: "Custo e margem" },
            { value: "duas", label: "As duas (vale o maior)" },
          ]}
          value={b}
          onChange={onBase}
        />
        <Button variant="ghost" disabled={!tabela} onClick={() => onAbrir("todos", vista)}>Ver e editar tabela</Button>
        {children}
      </div>
      {erro && <p className="sug-erro" role="alert">{erro}</p>}
      {tabela && (
        <div className="sug-chips" role="group" aria-label="O que falta preencher">
          {(["preco", "custo", "margem", "tudo"] as const).map((f) => (
            <button key={f} type="button" className={n[f] ? "falta" : undefined} onClick={() => onAbrir(f, f === "preco" || f === "tudo" ? "preco" : "margem")}>
              {ROTULO_FALTA[f]} <span>{count(n[f])}</span>
            </button>
          ))}
          <span className="sug-nd">de {count(tabela.linhas.length)} SKUs ativos</span>
        </div>
      )}
    </div>
  );
}

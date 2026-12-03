"use client";

import * as React from "react";
import { ArrowLeft } from "lucide-react";
import { Badge, Button } from "@/components/ui/primitives";
import { DataTable, type Column } from "@/components/ui/data-table";
import { cn } from "@/lib/utils";
import { money, moneyShort, pct, count } from "@/lib/format";
import type { DadosTrafegoPago, LinhaAnuncioAds } from "@/lib/dados/trafego-pago";
import {
  agruparAds, chaveCampanha, chaveSku, concentracao, conversaoDeVisita, lerAds, resumirAds,
  type FatoAds, type LeituraAds, type ResumoAds,
} from "@/lib/trafego-grupos";

export type LinhaGrupo = ResumoAds & {
  chave: string;
  nome: string;
  detalhe: string;
  anuncios: number;
  /** % do investimento de onde a lista saiu. */
  fatia: number;
  antes: ResumoAds | null;
  /** Unidades ÷ visitas, orgânico incluído. */
  geral: number | null;
  sobra: number | null;
  leitura: LeituraAds;
};

export type Agrupamento = "conta" | "sku" | "campanha";

/** A margem que sobra do grupo; um anúncio sem custo deixa o grupo sem resposta. */
function sobraDe(mlbs: string[], porMlb: Map<string, LinhaAnuncioAds>) {
  let soma = 0;
  for (const mlb of mlbs) {
    const s = porMlb.get(mlb)?.sobraAposMidia;
    if (s == null) return null;
    soma += s;
  }
  return soma;
}

export function montarGrupos(dados: DadosTrafegoPago, por: Agrupamento): LinhaGrupo[] {
  const chave = por === "conta" ? (f: FatoAds) => f.conta : por === "sku" ? chaveSku : chaveCampanha;
  const media = resumirAds(dados.fatos);
  const antes = agruparAds(dados.fatosAntes, chave);
  const porMlb = new Map(dados.linhas.map((l) => [l.mlb, l]));
  const campanhas = new Map(dados.campanhas.map((c) => [chaveCampanha(c), c]));
  return [...agruparAds(dados.fatos, chave)].map(([k, fatos]) => {
    const r = resumirAds(fatos);
    const mlbs = [...new Set(fatos.map((f) => f.mlb))];
    /* Conta e SKU convertem com TODOS os anúncios deles, com mídia ou sem;
       a campanha, só com os que estão dentro dela. */
    const anuncios = dados.oportunidades.filter((o) =>
      por === "conta" ? o.conta === k : por === "sku" ? chaveSku(o) === k : mlbs.includes(o.mlb)
    );
    const titulo = porMlb.get(mlbs[0])?.titulo ?? "";
    const anteriores = antes.get(k);
    return {
      ...r,
      chave: k,
      nome: por === "conta" ? k : por === "sku" ? k : fatos[0].campanha,
      detalhe: por === "sku" ? titulo : por === "campanha" ? fatos[0].conta : "",
      anuncios: mlbs.length,
      fatia: media.investimento > 0 ? (r.investimento * 100) / media.investimento : 0,
      antes: anteriores ? resumirAds(anteriores) : null,
      geral: conversaoDeVisita(anuncios),
      sobra: por === "campanha" ? campanhas.get(k)?.sobraAposMidia ?? null : sobraDe(mlbs, porMlb),
      leitura: lerAds(r, media),
    };
  });
}

const taxa = (v: number | null, casas = 1) => (v == null ? "—" : pct(v, casas));
const n2 = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** As colunas de mídia, iguais em toda visão. */
export function colunasDeMidia<T>(
  ler: (x: T) => ResumoAds & { antes?: ResumoAds | null; geral?: number | null; leitura?: LeituraAds; fatia?: number }
): Column<T>[] {
  const simples = (key: string, header: string, v: (r: ResumoAds) => number | null, fmt: (v: number) => string): Column<T> => ({
    key, header, align: "right",
    sortValue: (x) => v(ler(x)),
    cell: (x) => {
      const valor = v(ler(x));
      return <span className={cn("num", valor == null && "text-ink-3")}>{valor == null ? "—" : fmt(valor)}</span>;
    },
  });
  return [
    {
      key: "investimento", header: "Investido", align: "right", mobile: "metric",
      sortValue: (x) => ler(x).investimento,
      cell: (x) => {
        const { investimento, fatia } = ler(x);
        return (
          <div className="flex flex-col items-end leading-tight">
            <span className="num text-ink">{money(investimento)}</span>
            {fatia != null && <span className="num text-[12px] text-ink-3">{pct(fatia, 0)} do gasto</span>}
          </div>
        );
      },
    },
    {
      key: "conversao", header: "Conversão ads", align: "right", mobile: "metric",
      sortValue: (x) => ler(x).conversao,
      cell: (x) => {
        const r = ler(x);
        const mudou = r.antes?.conversao != null && r.conversao != null ? r.conversao - r.antes.conversao : null;
        return (
          <div className="flex flex-col items-end leading-tight" title={r.conversaoDireta != null ? `${taxa(r.conversaoDireta, 2)} do próprio anúncio clicado` : undefined}>
            <span className={cn("num", r.conversao == null ? "text-ink-3" : "font-medium text-ink")}>{taxa(r.conversao, 2)}</span>
            {mudou != null && r.antes && (
              <span className={cn("num text-[12px]", Math.abs(mudou) < 0.05 ? "text-ink-3" : mudou > 0 ? "text-up" : "text-down")}>era {taxa(r.antes.conversao, 2)}</span>
            )}
          </div>
        );
      },
    },
    simples("geral", "Conversão geral", (r) => (r as { geral?: number | null }).geral ?? null, (v) => pct(v, 2)),
    simples("cliques", "Cliques", (r) => r.cliques, count),
    simples("vendas", "Vendas ads", (r) => r.vendas, count),
    simples("custoPorVenda", "Custo por venda", (r) => r.custoPorVenda, money),
    simples("ctr", "CTR", (r) => r.ctr, (v) => pct(v, 2)),
    simples("cpc", "CPC", (r) => r.cpc, money),
    simples("receita", "Receita ads", (r) => r.receita, moneyShort),
    { ...simples("acos", "ACOS", (r) => r.acos, (v) => pct(v, 1)), mobile: "metric" },
    simples("roas", "ROAS", (r) => r.roas, n2),
    {
      key: "leitura", header: "Contra a conta",
      sortValue: (x) => ler(x).leitura?.rotulo ?? "",
      cell: (x) => {
        const l = ler(x).leitura;
        return l ? <Badge tone={l.tom}>{l.rotulo}</Badge> : null;
      },
    },
  ];
}

const colunaSobra = <T,>(sobra: (x: T) => number | null): Column<T> => ({
  key: "sobra", header: "Sobra", align: "right",
  sortValue: sobra,
  cell: (x) => {
    const v = sobra(x);
    return v == null ? <span className="text-[12px] text-ink-3">sem custo</span> : <span className={cn("num font-semibold", v >= 0 ? "text-up" : "text-down")}>{moneyShort(v)}</span>;
  },
});

export function TabelaGrupos({ dados, por, abrir }: { dados: DadosTrafegoPago; por: Agrupamento; abrir?: (g: LinhaGrupo) => void }) {
  const linhas = React.useMemo(() => montarGrupos(dados, por), [dados, por]);
  const colunas: Column<LinhaGrupo>[] = [
    {
      key: "nome",
      header: por === "conta" ? "Conta" : por === "sku" ? "SKU" : "Campanha",
      sticky: true, mobile: "title",
      sortValue: (g) => g.nome,
      cell: (g) => (
        <div className="min-w-0 max-w-[280px]">
          {abrir
            ? <button type="button" onClick={() => abrir(g)} className="min-h-8 text-left text-[13px] font-medium text-brand hover:underline [overflow-wrap:anywhere]">{g.nome}</button>
            : <p className="text-[13px] font-medium text-ink [overflow-wrap:anywhere]">{g.nome}</p>}
          {g.detalhe && <p className="text-[12px] text-ink-2">{g.detalhe}</p>}
          <p className="num text-[12px] text-ink-3">{count(g.anuncios)} {g.anuncios === 1 ? "anúncio" : "anúncios"}</p>
        </div>
      ),
    },
    ...colunasDeMidia<LinhaGrupo>((g) => g),
    colunaSobra<LinhaGrupo>((g) => g.sobra),
  ];
  return (
    <DataTable
      key={por}
      columns={colunas}
      rows={linhas}
      rowKey={(g) => g.chave}
      onRowClick={abrir}
      defaultSort={{ key: "investimento", dir: "desc" }}
      empty={<p className="px-4 py-6 text-[13px] text-ink-3">Nada nesta janela.</p>}
    />
  );
}

type ProdutoDaCampanha = ResumoAds & {
  linha: LinhaAnuncioAds;
  fatia: number;
  antes: ResumoAds | null;
  geral: number | null;
  leitura: LeituraAds;
};

/** A campanha por dentro: só os produtos dela, com os números de dentro dela. */
export function CampanhaAberta({ dados, chave, voltar, celula }: {
  dados: DadosTrafegoPago;
  chave: string;
  voltar: () => void;
  celula: (l: LinhaAnuncioAds) => React.ReactNode;
}) {
  const fatos = dados.fatos.filter((f) => chaveCampanha(f) === chave);
  const antesFatos = dados.fatosAntes.filter((f) => chaveCampanha(f) === chave);
  const total = resumirAds(fatos);
  const antes = antesFatos.length ? resumirAds(antesFatos) : null;
  const conta = resumirAds(dados.fatos);
  const porMlb = new Map(dados.linhas.map((l) => [l.mlb, l]));
  const visitas = new Map(dados.oportunidades.map((o) => [o.mlb, o]));
  const antesPorMlb = agruparAds(antesFatos, (f) => f.mlb);

  const produtos: ProdutoDaCampanha[] = [...agruparAds(fatos, (f) => f.mlb)].flatMap(([mlb, fs]) => {
    const linha = porMlb.get(mlb);
    if (!linha) return [];
    const r = resumirAds(fs), a = antesPorMlb.get(mlb), o = visitas.get(mlb);
    return [{
      ...r, linha,
      fatia: total.investimento > 0 ? (r.investimento * 100) / total.investimento : 0,
      antes: a ? resumirAds(a) : null,
      geral: o ? conversaoDeVisita([o]) : null,
      leitura: lerAds(r, conta),
    }];
  });
  const levam80 = concentracao(produtos.map((p) => p.investimento));
  const semVenda = produtos.filter((p) => p.investimento > 0 && !p.vendas);

  const cartoes: { r: string; v: string; nota?: string; tom?: string }[] = [
    {
      r: "Conversão ads", v: taxa(total.conversao, 2),
      nota: `conta ${taxa(conta.conversao, 2)}${antes ? ` · era ${taxa(antes.conversao, 2)}` : ""}`,
      tom: total.conversao != null && conta.conversao != null ? (total.conversao >= conta.conversao ? "text-up" : "text-down") : undefined,
    },
    { r: "Investido", v: money(total.investimento), nota: antes ? `era ${money(antes.investimento)}` : undefined },
    { r: "Custo por venda", v: total.custoPorVenda == null ? "—" : money(total.custoPorVenda), nota: `conta ${conta.custoPorVenda == null ? "—" : money(conta.custoPorVenda)}` },
    { r: "ACOS", v: taxa(total.acos), nota: `conta ${taxa(conta.acos)}${antes ? ` · era ${taxa(antes.acos)}` : ""}` },
    { r: "CTR", v: taxa(total.ctr, 2), nota: `conta ${taxa(conta.ctr, 2)}` },
    { r: "CPC", v: total.cpc == null ? "—" : money(total.cpc), nota: `conta ${conta.cpc == null ? "—" : money(conta.cpc)}` },
    { r: "80% do gasto em", v: `${levam80} de ${produtos.length}`, nota: "anúncios" },
    { r: "Gasto sem venda", v: money(semVenda.reduce((s, p) => s + p.investimento, 0)), nota: `${count(semVenda.length)} ${semVenda.length === 1 ? "anúncio" : "anúncios"}`, tom: semVenda.length ? "text-down" : undefined },
  ];

  const colunas: Column<ProdutoDaCampanha>[] = [
    { key: "anuncio", header: "Produto", sticky: true, mobile: "title", sortValue: (p) => p.linha.sku || p.linha.mlb, cell: (p) => celula(p.linha) },
    ...colunasDeMidia<ProdutoDaCampanha>((p) => p),
    colunaSobra<ProdutoDaCampanha>((p) => (p.linha.campanhas.length > 1 ? null : p.linha.sobraAposMidia)),
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 border-b border-line p-3">
        <Button size="sm" className="max-md:h-11" onClick={voltar}><ArrowLeft size={15} aria-hidden />Campanhas</Button>
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold text-ink [overflow-wrap:anywhere]">{fatos[0]?.campanha}</h2>
          <p className="text-[12px] text-ink-3">{fatos[0]?.conta}</p>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-px border-b border-line bg-line md:grid-cols-4">
        {cartoes.map((c) => (
          <div key={c.r} className="bg-panel p-4">
            <dt className="text-[12px] text-ink-3">{c.r}</dt>
            <dd className={cn("num mt-1 text-[22px] font-semibold leading-7", c.tom ?? "text-ink")}>{c.v}</dd>
            {c.nota && <dd className="num text-[12px] text-ink-3">{c.nota}</dd>}
          </div>
        ))}
      </dl>
      <DataTable columns={colunas} rows={produtos} rowKey={(p) => p.linha.mlb} defaultSort={{ key: "investimento", dir: "desc" }} />
    </div>
  );
}

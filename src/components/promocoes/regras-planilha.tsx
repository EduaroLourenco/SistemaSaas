"use client";
import * as React from "react";
import { Field, Input, Segmented, Toggle } from "@/components/ui/controls";
import { count, money } from "@/lib/format";
import { CHAVES_PADRAO, processItem, type CasoPlanilha, type ChavesPlanilha, type FormulaBaseData, type PrecoDaOferta, type RegraPreco } from "@/lib/planilhas/motor-promocoes";
import type { CodigoEfeito, EfeitoChave, Simulacao } from "@/lib/planilhas/simular-regras";
import type { ResumoRegra } from "./painel-regras";
import "./regras-planilha.css";

/** Tudo que decide o preenchimento da planilha. */
export type EstadoRegras = {
  modo: RegraPreco["modo"];
  margemMinima: string;
  tolerancia: string;
  /** A tolerância pode furar a margem. Só nas bases de margem. */
  furaMargem: boolean;
  /** A tabela é piso (não alvo). Só nas bases de tabela. Separada da margem desde 04/12/2026. */
  tabelaComoPiso: boolean;
  chaves: ChavesPlanilha;
  /** Só desta rodada: não é salvo. */
  descontoExtra: string;
};

export const REGRAS_INICIAIS: EstadoRegras = { modo: "tabela", margemMinima: "8", tolerancia: "5", furaMargem: false, tabelaComoPiso: false, chaves: CHAVES_PADRAO, descontoExtra: "0" };

const BASES: { value: RegraPreco["modo"]; label: string }[] = [
  { value: "tabela", label: "Tabela de preço" },
  { value: "margem", label: "Custo e margem" },
  { value: "maior", label: "O maior dos dois" },
];

export const numeroBr = (t: string) => {
  const n = Number(t.trim().replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
/** Aceita 5 ou 0,05. */
export const fracaoExtra = (t: string) => { const n = numeroBr(t); return n >= 1 ? n / 100 : n; };
const pct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

/** O que vai para o banco. O desconto extra é da rodada e fica fora. */
export const paraSalvar = (e: EstadoRegras) => ({
  usarComoPiso: e.furaMargem, toleranciaPct: numeroBr(e.tolerancia),
  planilha: { modo: e.modo, margemMinima: numeroBr(e.margemMinima), chaves: e.chaves, tabelaComoPiso: e.tabelaComoPiso },
});

/** Piso ou alvo para o motor: na margem pura manda a chave da margem; com tabela no meio, a da tabela. */
export const comoUsarDe = (e: EstadoRegras): "piso" | "alvo" => ((e.modo === "margem" ? e.furaMargem : e.tabelaComoPiso) ? "piso" : "alvo");

const CASOS: { caso: CasoPlanilha; titulo: string; veio: string; nota?: string }[] = [
  { caso: "reducao", titulo: "Com redução de tarifa", veio: "Preço do Meli", nota: "Nos anúncios em que a planilha do Meli não deixa mudar o preço, não dá para baixar: entra no preço do Meli." },
  { caso: "semReducao", titulo: "Do Meli, sem redução", veio: "Preço do Meli" },
  { caso: "nossa", titulo: "Criada por nós", veio: "Preço da planilha", nota: "A porcentagem é inteira: para no ponto mais perto, sem passar do escolhido" },
];

const SEMPRE = [
  "Oferta já aceita não é alterada",
  "O preço nunca fica acima do que o Meli pediu",
  "Relâmpago automática: só aceita ou recusa",
  "Campanha nossa: desconto de 5% para cima",
  "Sem preço ou custo cadastrado, fica fora",
];

/** O que o painel mostra fechado. */
export function resumoPlanilha(e: EstadoRegras): ResumoRegra[] {
  const c = e.chaves;
  const tol = pct(numeroBr(e.tolerancia));
  const menos = `mínimo −${tol}`;
  const base = BASES.find((b) => b.value === e.modo)!.label;
  const notaMin = `tolerância ${tol}${e.modo !== "margem" && e.tabelaComoPiso ? " · tabela como piso" : ""}${e.modo !== "tabela" && e.furaMargem ? " · fura a margem" : ""}`;
  return [
    c.aumento && c.aumentoPct > 0
      ? { rotulo: "Nosso mínimo", valor: `${base} +${pct(c.aumentoPct)}`, nota: notaMin, tom: "aumento" }
      : { rotulo: "Nosso mínimo", valor: base, nota: notaMin },
    ...CASOS.map(({ caso, titulo, veio }): ResumoRegra => {
      if (!c[caso]) return { rotulo: titulo, valor: "Não entra", tom: "fora" };
      const preco = c[`${caso}Preco`];
      const aceita = c[`${caso}Tolerancia`] || preco === "tolerancia";
      if (caso !== "nossa") return {
        rotulo: titulo,
        valor: preco === "canal" ? veio : `Se pedir mais, oferta o ${preco === "minimo" ? "mínimo" : menos}`,
        nota: `aceita até o ${aceita ? menos : "mínimo"}`,
      };
      return {
        rotulo: titulo,
        valor: preco === "canal" ? veio : preco === "minimo" ? "Até o mínimo" : `Até o ${menos}`,
        nota: caso === "nossa" && preco !== "canal" ? undefined : `aceita até o ${aceita ? menos : "mínimo"}`,
      };
    }),
    ...(fracaoExtra(e.descontoExtra) > 0 ? [{ rotulo: "Desconto extra", valor: pct(fracaoExtra(e.descontoExtra) * 100), nota: "só nesta rodada", tom: "aviso" as const }] : []),
  ];
}

/* O exemplo roda o motor de verdade, num anúncio clássico de mentira. */
function exemplo(e: EstadoRegras, caso: CasoPlanilha, minimo: number, proposta: number, cheio: number) {
  const faixas: Record<number, number> = {};
  for (let k = 0; k <= 400; k++) faixas[k / 1000] = minimo;
  const base: FormulaBaseData = {
    baseMlb: new Map([["MLB1", { tipo: "Clássico", padrao: 0.115 }]]),
    precosSKU: new Map([["X", faixas]]),
    precosMLB: new Map(),
    regra: { modo: "tabela", margemMinima: 0, comoUsar: e.tabelaComoPiso ? "piso" : "alvo", toleranciaPct: numeroBr(e.tolerancia), chaves: e.chaves },
  };
  const r = processItem("MLB1", "X", caso === "reducao" ? proposta * 0.03 : null, proposta, cheio, base, "S", "N", fracaoExtra(e.descontoExtra), undefined, caso === "nossa");
  const tabela = r.tabelaCalculada ?? minimo;
  if (r.action !== "S") return { preco: null, tabela };
  /* Mesma trava da planilha: acima do preço do Meli não sobe. */
  if (caso !== "nossa" && r.newPrice != null && r.newPrice > proposta + 0.01) return { preco: null, tabela };
  return { preco: r.newPrice ?? proposta, tabela };
}

/** O que sai em cada faixa de preço que o Meli pode pedir: roda o motor uma vez por faixa, com o mínimo do exemplo. */
function faixas(e: EstadoRegras, caso: CasoPlanilha, minimo: number, cheio: number) {
  const m = exemplo(e, caso, minimo, minimo * 1.2, cheio).tabela;
  const t = numeroBr(e.tolerancia) / 100;
  const fundo = Math.round(m * (1 - t) * 100) / 100;
  const sai = (pede: number) => {
    const p = exemplo(e, caso, minimo, pede, cheio).preco;
    return p == null ? "não participa" : Math.abs(p - pede) < 0.01 ? "aceita o preço do Meli" : `oferta ${money(p)}`;
  };
  return [
    { quando: `Se o Meli pedir mais que ${money(m)}`, sai: sai(m * 1.2) },
    ...(t > 0 ? [{ quando: `Se pedir entre ${money(fundo)} e ${money(m)}`, sai: sai((m + fundo) / 2) }] : []),
    { quando: `Se pedir menos que ${money(fundo)}`, sai: sai(fundo * 0.98) },
  ];
}

/** Onde o preço cai entre o mínimo com tolerância, o mínimo e o pedido. */
function Regua({ minimo, comTol, proposta, preco }: { minimo: number; comTol: number; proposta: number; preco: number | null }) {
  const de = Math.min(comTol, proposta) * 0.97;
  const ate = Math.max(minimo, proposta, preco ?? 0) * 1.03;
  const x = (v: number) => `${Math.min(100, Math.max(0, ((v - de) / (ate - de || 1)) * 100))}%`;
  return (
    <div className="regp-regua" aria-hidden="true">
      <span className="faixa" style={{ left: x(comTol), right: `calc(100% - ${x(minimo)})` }} />
      <i style={{ left: x(minimo) }} />
      <i className="pede" style={{ left: x(proposta) }} />
      {preco != null && <b style={{ left: x(preco) }} />}
    </div>
  );
}

const PRECOS = ["canal", "minimo", "tolerancia"] as const;

export function RegrasPlanilha({ estado: e, onMudar, simulacao, podeSimular, simulando, onSimular }: {
  estado: EstadoRegras;
  onMudar: (e: EstadoRegras) => void;
  simulacao: Simulacao | null;
  podeSimular: boolean;
  simulando: boolean;
  onSimular: () => void;
}) {
  const [ex, setEx] = React.useState({ minimo: "100", proposta: "120", cheio: "150" });
  const c = e.chaves;
  const mudar = (novo: Partial<ChavesPlanilha>) => onMudar({ ...e, chaves: { ...c, ...novo } });
  const menos = `Mínimo −${pct(numeroBr(e.tolerancia))}`;
  const [minimo, proposta, cheio] = [numeroBr(ex.minimo), numeroBr(ex.proposta), numeroBr(ex.cheio)];

  return (
    <div className="regp">
      <section className="regp-bloco">
        <h3>Nosso mínimo</h3>
        <div className="regp-campos">
          <Field label="Vem de"><Segmented options={BASES} value={e.modo} onChange={(modo) => onMudar({ ...e, modo })} /></Field>
          <Field label="Tolerância (%)"><Input inputMode="decimal" value={e.tolerancia} onChange={(x) => onMudar({ ...e, tolerancia: x.target.value })} /></Field>
          {e.modo !== "tabela" && <Field label="Margem mínima (%)"><Input inputMode="decimal" value={e.margemMinima} onChange={(x) => onMudar({ ...e, margemMinima: x.target.value })} /></Field>}
          <Field label="Desconto extra (%)" hint="só nesta rodada"><Input inputMode="decimal" value={e.descontoExtra} onChange={(x) => onMudar({ ...e, descontoExtra: x.target.value })} /></Field>
        </div>
        <div className={`regp-aumento${c.aumento ? " on" : ""}`}>
          <Toggle checked={c.aumento} onChange={(aumento) => mudar({ aumento })} label="Aumentar todos os mínimos" hint={c.aumento ? `R$ 100,00 vira ${money(100 * (1 + c.aumentoPct / 100))}` : "para sobrar margem de cupom"} />
          {c.aumento && <AumentoPct valor={c.aumentoPct} onMudar={(aumentoPct) => mudar({ aumentoPct })} />}
          {simulacao && <Efeito rotulo={c.aumento ? "Sem o aumento" : `Com +${pct(c.aumentoPct)}`} e={simulacao.efeitos.aumento} />}
        </div>
        {/* Duas chaves, cada uma na base que ela muda: ligar uma não liga a outra. */}
        {e.modo !== "margem" && <Toggle checked={e.tabelaComoPiso} onChange={(tabelaComoPiso) => onMudar({ ...e, tabelaComoPiso })} label="A tabela é piso" hint={e.tabelaComoPiso ? "linha sem preço do Meli sai no mínimo − tolerância, e o desconto extra parte daí" : "linha sem preço do Meli sai no mínimo cheio, e o desconto extra parte dele"} />}
        {e.modo !== "tabela" && <Toggle checked={e.furaMargem} onChange={(furaMargem) => onMudar({ ...e, furaMargem })} label="A tolerância pode furar a margem" hint={e.furaMargem ? "aceita abaixo da margem mínima" : "com a tolerância inteira, ainda sobra a margem mínima"} />}
        {fracaoExtra(e.descontoExtra) > 0 && <p className="regp-aviso">Desconto extra ligado: sem redução e na nossa, vende abaixo do mínimo.</p>}
      </section>

      <section className="regp-bloco">
        <h3>Em cada tipo de campanha</h3>
        <div className="regp-ex">
          <Field label="Exemplo: mínimo"><Input inputMode="decimal" value={ex.minimo} onChange={(x) => setEx({ ...ex, minimo: x.target.value })} /></Field>
          <Field label="Preço pedido"><Input inputMode="decimal" value={ex.proposta} onChange={(x) => setEx({ ...ex, proposta: x.target.value })} /></Field>
          <Field label="Preço cheio"><Input inputMode="decimal" value={ex.cheio} onChange={(x) => setEx({ ...ex, cheio: x.target.value })} /></Field>
        </div>
        <div className="regp-grupos">
          {CASOS.map(({ caso, titulo, veio, nota }) => {
            const r = exemplo(e, caso, minimo, proposta, cheio);
            const kPreco = `${caso}Preco` as const;
            const kTol = `${caso}Tolerancia` as const;
            const preco = c[kPreco];
            const ajustaNossa = caso === "nossa" && preco !== "canal";
            const doMeli = caso !== "nossa";
            const rotulo: Record<PrecoDaOferta, string> = { canal: doMeli ? "Não baixa" : veio, minimo: "Mínimo", tolerancia: menos };
            return (
              <section key={caso} className={`regp-grupo${c[caso] ? "" : " off"}`}>
                <header>
                  <Toggle checked={c[caso]} onChange={(v) => mudar({ [caso]: v })} label={titulo} hint={c[caso] ? "entra" : "não entra"} />
                  <p className={`regp-res ${r.preco != null ? "entra" : "fora"}`} aria-live="polite"><span>No exemplo</span><b>{r.preco != null ? money(r.preco) : "Fica fora"}</b></p>
                  <Regua minimo={r.tabela} comTol={r.tabela * (1 - numeroBr(e.tolerancia) / 100)} proposta={proposta} preco={r.preco} />
                  {simulacao && <Efeito rotulo={c[caso] ? "Sem este tipo" : "Com este tipo"} e={simulacao.efeitos[caso]} />}
                </header>
                {c[caso] && <>
                  <div className="regp-regra">
                    <p className="regp-perg">{doMeli ? "Se o Meli pedir mais, baixar para" : "Ofertar a que preço"}</p>
                    <Segmented
                      options={PRECOS.map((v) => ({ value: v, label: rotulo[v] }))}
                      value={preco}
                      /* Quem desce até a tolerância também a aceita. */
                      onChange={(v) => mudar({ [kPreco]: v, ...(v === "tolerancia" && caso !== "nossa" ? { [kTol]: true } : {}) })}
                    />
                    {!doMeli && nota && preco !== "canal" && <p className="regp-nota">{nota}</p>}
                    {simulacao && PRECOS.filter((v) => v !== preco).map((v) => <Efeito key={v} rotulo={rotulo[v]} e={simulacao.efeitos[`${kPreco}:${v}` as CodigoEfeito]} />)}
                  </div>
                  <div className="regp-regra">
                    <p className="regp-perg">{ajustaNossa ? "Se o mínimo não der 5% de desconto" : "Menor preço que aceita"}</p>
                    {preco === "tolerancia"
                      ? <p className="regp-nota">{ajustaNossa ? "Fica fora" : `${menos}, o mesmo da oferta`}</p>
                      : <Segmented
                          options={ajustaNossa ? [{ value: "nao", label: "Fica fora" }, { value: "sim", label: "Usa a tolerância" }] : [{ value: "nao", label: "Mínimo" }, { value: "sim", label: menos }]}
                          value={c[kTol] ? "sim" : "nao"}
                          onChange={(v) => mudar({ [kTol]: v === "sim" })}
                        />}
                    {simulacao && preco !== "tolerancia" && <Efeito rotulo={c[kTol] ? "Sem a tolerância" : "Com a tolerância"} e={simulacao.efeitos[kTol]} />}
                  </div>
                  {doMeli && <div className="regp-regra">
                    <p className="regp-perg">Como fica</p>
                    <ul className="regp-como">{faixas(e, caso, minimo, cheio).map((f) => <li key={f.quando}>{f.quando}: <b>{f.sai}</b></li>)}</ul>
                    {nota && preco !== "canal" && <p className="regp-nota">{nota}</p>}
                  </div>}
                </>}
              </section>
            );
          })}
        </div>
        <p className="regp-leg"><span className="pede" /> preço pedido <span className="min" /> mínimo <span className="tol" /> tolerância <span className="sai" /> preço que sai</p>
      </section>

      <div className="regp-sim">
        <button type="button" onClick={onSimular} disabled={!podeSimular || simulando}>{simulando ? "Simulando…" : "Simular nas planilhas"}</button>
        {simulacao
          ? <p><b>{count(simulacao.participam)}</b> de {count(simulacao.lidos)} entram · <b>{count(simulacao.reescritos)}</b> com preço trocado</p>
          : <p>{podeSimular ? "mostra o efeito de cada escolha, sem gravar" : "envie a planilha para simular"}</p>}
      </div>

      <details className="regp-sempre"><summary>Sempre valem</summary><ul>{SEMPRE.map((t) => <li key={t}>{t}</li>)}</ul></details>
    </div>
  );
}

/** Guarda o texto para dar para apagar e digitar; vazio e zero não mudam o número (para zerar, desligue). */
export function AumentoPct({ valor, onMudar }: { valor: number; onMudar: (n: number) => void }) {
  const [t, setT] = React.useState(String(valor).replace(".", ","));
  React.useEffect(() => { setT((a) => (numeroBr(a) === valor ? a : String(valor).replace(".", ","))); }, [valor]);
  return (
    <div className="regp-aumento-pct">
      {[3, 5, 10].map((n) => <button key={n} type="button" aria-pressed={valor === n} onClick={() => onMudar(n)}>+{n}%</button>)}
      <Input aria-label="Aumento do mínimo (%)" inputMode="decimal" value={t} onChange={(x) => { setT(x.target.value); const n = Math.min(50, numeroBr(x.target.value)); if (n > 0) onMudar(n); }} />
    </div>
  );
}

function Efeito({ rotulo, e }: { rotulo: string; e: EfeitoChave | undefined }) {
  if (!e) return null;
  const partes = [e.entram && `${count(e.entram)} entram`, e.saem && `${count(e.saem)} saem`, e.precos && `${count(e.precos)} mudam de preço`].filter(Boolean);
  const titulo = `${rotulo}: ${partes.join(" · ") || "nada muda"}`;
  if (!e.exemplos.length) return <p className="regp-ef">{titulo}</p>;
  return (
    <details className="regp-ef"><summary>{titulo}</summary>
      <ul>{e.exemplos.map((x, i) => <li key={i}><span>{x.titulo || x.mlb}</span><b className="num">{x.antes} → {x.depois}</b></li>)}</ul>
    </details>
  );
}

"use client";
import * as React from "react";
import { Field, Input, Segmented, Toggle } from "@/components/ui/controls";
import { count, money } from "@/lib/format";
import { CHAVES_PADRAO, processItem, type CasoPlanilha, type ChavesPlanilha, type FormulaBaseData, type PrecoDaOferta, type RegraPreco } from "@/lib/planilhas/motor-promocoes";
import type { CodigoEfeito, EfeitoChave, Simulacao } from "@/lib/planilhas/simular-regras";
import { ExemploAnimado, type CenaExemplo, type RegraNoMapa } from "./painel-regras";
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

/** A escolha da base, que fica no topo do painel. */
export const BaseDaPlanilha = ({ e, onMudar }: { e: EstadoRegras; onMudar: (e: EstadoRegras) => void }) =>
  <Segmented options={BASES} value={e.modo} onChange={(modo) => onMudar({ ...e, modo })} />;

export const usaDaPlanilha = (e: EstadoRegras) => ({ tabela: e.modo !== "margem", custo: e.modo !== "tabela" });

/** Cada regra na raia em que mexe, com liga e desliga onde houver. */
export function mapaPlanilha(e: EstadoRegras, onMudar: (e: EstadoRegras) => void): RegraNoMapa[] {
  const c = e.chaves;
  const tol = pct(numeroBr(e.tolerancia));
  const mudar = (novo: Partial<ChavesPlanilha>) => onMudar({ ...e, chaves: { ...c, ...novo } });
  const extra = fracaoExtra(e.descontoExtra);
  return [
    { id: "piso", onde: "tabela", nome: "Tabela é piso", ligada: e.tabelaComoPiso, onVirar: () => onMudar({ ...e, tabelaComoPiso: !e.tabelaComoPiso }) },
    { id: "margem", onde: "custo", nome: "Margem mínima", valor: pct(numeroBr(e.margemMinima)), ligada: true },
    { id: "fura", onde: "custo", nome: "Tolerância fura a margem", ligada: e.furaMargem, onVirar: () => onMudar({ ...e, furaMargem: !e.furaMargem }) },
    { id: "tolerancia", onde: "ambas", nome: "Tolerância", valor: `−${tol}`, ligada: numeroBr(e.tolerancia) > 0 },
    { id: "aumento", onde: "ambas", nome: "Aumentar mínimos", valor: c.aumento ? `+${pct(c.aumentoPct)}` : undefined, ligada: c.aumento, onVirar: () => mudar({ aumento: !c.aumento }) },
    ...CASOS.map(({ caso, titulo }): RegraNoMapa => {
      const preco = c[`${caso}Preco`];
      const valor = preco === "canal" ? (caso === "nossa" ? "preço da planilha" : "não baixa") : preco === "minimo" ? "até o mínimo" : `até −${tol}`;
      return { id: caso, onde: "ambas", nome: titulo, valor: c[caso] ? valor : undefined, ligada: c[caso], onVirar: () => mudar({ [caso]: !c[caso] }) };
    }),
    ...(extra > 0 ? [{ id: "extra", onde: "ambas" as const, nome: "Desconto extra", valor: pct(extra * 100), nota: "só nesta rodada", ligada: true }] : []),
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

/** Três pedidos para o mesmo mínimo: acima dele, na tolerância e abaixo. Cada um roda o motor. */
function cenasDoCaso(e: EstadoRegras, caso: CasoPlanilha): CenaExemplo[] {
  const MIN = 100, CHEIO = 150;
  const { veio } = CASOS.find((x) => x.caso === caso)!;
  const m = exemplo(e, caso, MIN, MIN * 1.2, CHEIO).tabela;
  const t = numeroBr(e.tolerancia) / 100;
  const fundo = Math.round(m * (1 - t) * 100) / 100;
  const marcas = [{ valor: m, rotulo: c0(e) ? `Mínimo +${pct(e.chaves.aumentoPct)}` : "Mínimo" }, ...(t > 0 ? [{ valor: fundo, rotulo: `Mínimo −${pct(t * 100)}` }] : [])];
  const faixa = t > 0 ? { de: fundo, ate: m, rotulo: "tolerância" } : null;
  const pedidos = [
    { id: "acima", titulo: "Pede mais", pede: Math.round(m * 1.18 * 100) / 100 },
    ...(t > 0 ? [{ id: "meio", titulo: "Pede na tolerância", pede: Math.round(((m + fundo) / 2) * 100) / 100 }] : []),
    { id: "abaixo", titulo: "Pede menos", pede: Math.round(fundo * 0.95 * 100) / 100 },
  ];
  return pedidos.map(({ id, titulo, pede }) => {
    const p = exemplo(e, caso, MIN, pede, CHEIO).preco;
    const resultado = p == null ? "Não participa" : Math.abs(p - pede) < 0.01 ? (caso === "nossa" ? "Entra no preço da planilha" : "Aceita o preço do Meli") : `Oferta ${money(p)}`;
    return { id, titulo, pede: { valor: pede, rotulo: veio }, marcas, faixa, sai: p, resultado };
  });
}
const c0 = (e: EstadoRegras) => e.chaves.aumento && e.chaves.aumentoPct > 0;

/** O exemplo do topo: escolhe o tipo de campanha e as cenas passam sozinhas. */
export function ExemploPlanilha({ e }: { e: EstadoRegras }) {
  const ligados = CASOS.filter(({ caso }) => e.chaves[caso]);
  const [caso, setCaso] = React.useState<CasoPlanilha>("reducao");
  const atual = ligados.find((x) => x.caso === caso) ?? ligados[0];
  if (!atual) return null;
  return (
    <ExemploAnimado
      key={atual.caso}
      cenas={cenasDoCaso(e, atual.caso)}
      topo={
        <div className="prg-ex-topo">
          <b>Exemplo</b><span>mínimo R$ 100,00</span>
          {ligados.length > 1 && (
            <div className="prg-tipos" role="group" aria-label="Tipo de campanha">
              {ligados.map((x) => <button key={x.caso} type="button" aria-pressed={x.caso === atual.caso} onClick={() => setCaso(x.caso)}>{x.titulo}</button>)}
            </div>
          )}
        </div>
      }
    />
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
  const c = e.chaves;
  const mudar = (novo: Partial<ChavesPlanilha>) => onMudar({ ...e, chaves: { ...c, ...novo } });
  const menos = `Mínimo −${pct(numeroBr(e.tolerancia))}`;

  return (
    <div className="regp">
      <section className="regp-bloco">
        <h3>Nosso mínimo</h3>
        <div className="regp-campos">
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
        <div className="regp-grupos">
          {CASOS.map(({ caso, titulo, veio, nota }) => {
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
                  {doMeli && nota && preco !== "canal" && <p className="regp-nota">{nota}</p>}
                </>}
              </section>
            );
          })}
        </div>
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

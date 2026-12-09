"use client";
import * as React from "react";
import { Field, Input, Segmented, Toggle } from "@/components/ui/controls";
import { count, money } from "@/lib/format";
import { CHAVES_PADRAO, processItem, type CasoPlanilha, type ChavesPlanilha, type FormulaBaseData, type PrecoDaOferta, type RegraPreco } from "@/lib/planilhas/motor-promocoes";
import type { CodigoEfeito, EfeitoChave, Simulacao } from "@/lib/planilhas/simular-regras";
import { BlocoCab, Cartao, ExemploAnimado, Frase, type CenaExemplo, type RegraNoMapa } from "./painel-regras";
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

const CASOS: { caso: CasoPlanilha; titulo: string; veio: string; oQueE: string; nota?: string }[] = [
  { caso: "reducao", titulo: "Com redução de tarifa", veio: "Preço do Meli", oQueE: "O Meli baixa a comissão se você der o desconto", nota: "Nos anúncios em que a planilha do Meli não deixa mudar o preço, não dá para baixar: entra no preço do Meli." },
  { caso: "semReducao", titulo: "Do Meli, sem redução", veio: "Preço do Meli", oQueE: "O Meli sugere o preço e a comissão fica igual" },
  { caso: "nossa", titulo: "Criada por nós", veio: "Preço da planilha", oQueE: "Campanha que você cria, com o preço da planilha", nota: "A porcentagem é inteira: para no ponto mais perto, sem passar do escolhido" },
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
  const t = numeroBr(e.tolerancia);
  const tol = pct(t);
  const menos = t > 0 ? `mínimo −${tol}` : "mínimo";
  const m = pct(numeroBr(e.margemMinima));
  const mudar = (novo: Partial<ChavesPlanilha>) => onMudar({ ...e, chaves: { ...c, ...novo } });
  const extra = fracaoExtra(e.descontoExtra);
  const NOME: Record<CasoPlanilha, string> = { reducao: "Campanha com redução de tarifa", semReducao: "Campanha do Meli sem redução", nossa: "Campanha criada por nós" };
  const frase = (caso: CasoPlanilha) => {
    const preco = c[`${caso}Preco`];
    const aceita = c[`${caso}Tolerancia`] || preco === "tolerancia" ? menos : "mínimo";
    if (caso === "nossa") {
      if (preco === "canal") return `usa o preço da planilha e aceita até o ${aceita}`;
      if (preco === "minimo") return `entra no mínimo; se ele não der 5% de desconto, ${c.nossaTolerancia ? "usa a tolerância" : "fica fora"}`;
      return `entra no ${menos}`;
    }
    if (preco === "canal") return `fica no preço do Meli e aceita até o ${aceita}`;
    if (preco === "minimo") return `se o Meli pedir mais, baixa para o mínimo; aceita até o ${aceita}`;
    return `baixa e aceita até o ${menos}`;
  };
  return [
    { id: "piso", onde: "tabela", texto: `Onde o Meli não dá preço, sai no ${e.tabelaComoPiso ? menos : "mínimo cheio"}`, ligada: e.tabelaComoPiso, onVirar: () => onMudar({ ...e, tabelaComoPiso: !e.tabelaComoPiso }) },
    { id: "margem", onde: "custo", texto: `O mínimo é o preço que deixa ${m} de margem`, ligada: true },
    { id: "fura", onde: "custo", texto: e.furaMargem ? `A tolerância pode vender com menos de ${m} de margem` : `Mesmo usando a tolerância, sobra ${m} de margem`, ligada: e.furaMargem, onVirar: () => onMudar({ ...e, furaMargem: !e.furaMargem }) },
    { id: "tolerancia", onde: "ambas", texto: t > 0 ? `Tolerância: aceita até ${tol} abaixo do mínimo` : "Sem tolerância: nada abaixo do mínimo", ligada: t > 0 },
    { id: "aumento", onde: "ambas", texto: c.aumento ? `Sobe todos os mínimos em ${pct(c.aumentoPct)}, para sobrar cupom` : "Mínimos sem acréscimo", ligada: c.aumento, onVirar: () => mudar({ aumento: !c.aumento }) },
    ...CASOS.map(({ caso }): RegraNoMapa => ({
      id: caso, onde: "ambas", texto: `${NOME[caso]}: ${c[caso] ? frase(caso) : "não participa"}`, ligada: c[caso], onVirar: () => mudar({ [caso]: !c[caso] }),
    })),
    ...(extra > 0 ? [{ id: "extra", onde: "ambas" as const, texto: `Desconto extra de ${pct(extra * 100)}, só nesta rodada`, ligada: true }] : []),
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
  if (caso === "nossa" && e.chaves.nossaPreco !== "canal") {
    const p = exemplo(e, caso, MIN, MIN * 1.2, CHEIO).preco;
    const onde = e.chaves.nossaPreco === "minimo" ? `mínimo de ${money(m)}` : `mínimo −${pct(t * 100)} (${money(fundo)})`;
    return [{
      id: "nossa", titulo: "Campanha nossa", pede: { valor: CHEIO, rotulo: "Preço cheio" }, marcas, faixa, sai: p,
      conta: p == null
        ? `Preço cheio de ${money(CHEIO)}: o ${onde} não chega a 5% de desconto.`
        : `Preço cheio de ${money(CHEIO)}. Entra no ${onde}, com desconto em % inteira, sem passar dele.`,
      resultado: p == null ? "Fica fora" : `Entra a ${money(p)}`,
    }];
  }
  const pedidos = [
    { id: "acima", titulo: "Pede mais", pede: Math.round(m * 1.18 * 100) / 100 },
    ...(t > 0 ? [{ id: "meio", titulo: "Pede na tolerância", pede: Math.round(((m + fundo) / 2) * 100) / 100 }] : []),
    { id: "abaixo", titulo: "Pede menos", pede: Math.round(fundo * 0.95 * 100) / 100 },
  ];
  return pedidos.map(({ id, titulo, pede }) => {
    const p = exemplo(e, caso, MIN, pede, CHEIO).preco;
    const resultado = p == null ? "Fica fora" : Math.abs(p - pede) < 0.01 ? (caso === "nossa" ? "Entra no preço da planilha" : "Aceita o preço do Meli") : `Entra a ${money(p)}`;
    const quem = `${caso === "nossa" ? "A planilha traz" : "O Meli pediu"} ${money(pede)}`;
    const conta = id === "acima" ? `${quem}, acima do seu mínimo de ${money(m)}.`
      : id === "meio" ? `${quem}: abaixo do mínimo de ${money(m)}, mas dentro da tolerância de ${pct(t * 100)} (até ${money(fundo)}).`
      : t > 0 ? `${quem}: abaixo de ${money(fundo)}, que é o mínimo menos a tolerância.` : `${quem}: abaixo do seu mínimo de ${money(m)}.`;
    return { id, titulo, pede: { valor: pede, rotulo: veio }, marcas, faixa, sai: p, conta, resultado };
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
          <b>Exemplo</b><span>produto com mínimo de R$ 100,00</span>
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
  const t = numeroBr(e.tolerancia);
  const menos = t > 0 ? `mínimo −${pct(t)}` : "mínimo";
  const fundo = money(100 * (1 - t / 100));
  const m = pct(numeroBr(e.margemMinima));
  const extra = fracaoExtra(e.descontoExtra);
  const num = (k: "tolerancia" | "margemMinima" | "descontoExtra", nome: string) =>
    <Input aria-label={nome} inputMode="decimal" value={e[k]} onChange={(x) => onMudar({ ...e, [k]: x.target.value })} />;

  return (
    <div className="regp">
      <div className="regp-sim">
        <button type="button" onClick={onSimular} disabled={!podeSimular || simulando}>{simulando ? "Testando…" : "Testar nas planilhas enviadas"}</button>
        {simulacao
          ? <p><b>{count(simulacao.participam)}</b> de {count(simulacao.lidos)} entram · <b>{count(simulacao.reescritos)}</b> com preço trocado. Cada ajuste abaixo mostra o que muda.</p>
          : <p>{podeSimular ? "Mostra quantos anúncios mudam com cada ajuste, sem gravar nada." : "Envie a planilha para testar."}</p>}
      </div>

      <section className="regp-bloco">
        <BlocoCab titulo="Seu preço mínimo">Nenhuma oferta fica abaixo dele, a não ser pela tolerância.</BlocoCab>
        <div className="prg-cartoes">
          <Cartao titulo="Tolerância" exemplo={t > 0 ? `Ex.: mínimo de R$ 100,00 → aceita até ${fundo}` : "Ex.: mínimo de R$ 100,00 → nada abaixo de R$ 100,00"}>
            <Frase antes="Aceita até" depois="% abaixo do mínimo">{num("tolerancia", "Tolerância (%)")}</Frase>
          </Cartao>
          {e.modo !== "tabela" && (
            <Cartao titulo="Margem mínima" exemplo="O mínimo é o menor preço que ainda deixa essa margem, depois de custo, frete, comissão e imposto">
              <Frase antes="Sobra pelo menos" depois="% de margem">{num("margemMinima", "Margem mínima (%)")}</Frase>
            </Cartao>
          )}
          <Cartao
            titulo="Aumentar todos os mínimos"
            chave={<Toggle nome="Aumentar todos os mínimos" checked={c.aumento} onChange={(aumento) => mudar({ aumento })} />}
            off={!c.aumento}
            exemplo={c.aumento ? `Ex.: mínimo de R$ 100,00 vira ${money(100 * (1 + c.aumentoPct / 100))}` : undefined}
            efeito={simulacao && <Efeito rotulo={c.aumento ? "Se desligar" : `Se ligar com +${pct(c.aumentoPct)}`} e={simulacao.efeitos.aumento} />}
          >
            {c.aumento ? <AumentoPct valor={c.aumentoPct} onMudar={(aumentoPct) => mudar({ aumentoPct })} /> : <p className="prg-dt-tx">Ligue para sobrar espaço para cupom.</p>}
          </Cartao>
          {/* Duas escolhas, cada uma na base que ela muda: uma não mexe na outra. */}
          {e.modo !== "margem" && (
            <Cartao titulo="Linha em que o Meli não dá preço" exemplo={`Ex.: mínimo de R$ 100,00 → sai a ${e.tabelaComoPiso ? fundo : "R$ 100,00"}${extra > 0 ? ", e o desconto extra parte daí" : ""}`}>
              <Segmented
                options={[{ value: "cheio", label: "Sai no mínimo" }, { value: "piso", label: t > 0 ? `Sai no ${menos}` : "Sai no mínimo − tolerância" }]}
                value={e.tabelaComoPiso ? "piso" : "cheio"}
                onChange={(v) => onMudar({ ...e, tabelaComoPiso: v === "piso" })}
              />
            </Cartao>
          )}
          {e.modo !== "tabela" && (
            <Cartao titulo="Tolerância e margem" exemplo={e.furaMargem ? `Com a tolerância, pode vender com menos de ${m} de margem` : `Mesmo com a tolerância inteira, sobram ${m} de margem`}>
              <Segmented
                options={[{ value: "fica", label: "A margem sempre fica" }, { value: "fura", label: "A tolerância passa dela" }]}
                value={e.furaMargem ? "fura" : "fica"}
                onChange={(v) => onMudar({ ...e, furaMargem: v === "fura" })}
              />
            </Cartao>
          )}
          <Cartao
            titulo="Desconto extra"
            aviso={extra > 0}
            exemplo={extra > 0 ? "Atenção: na campanha sem redução e na nossa, vende abaixo do mínimo" : "Não fica salvo: vale só para a planilha de agora"}
          >
            <Frase antes="Mais" depois="% de desconto, só nesta rodada">{num("descontoExtra", "Desconto extra (%)")}</Frase>
          </Cartao>
        </div>
      </section>

      <section className="regp-bloco">
        <BlocoCab titulo="Em cada tipo de campanha">Ligue o tipo e escolha o preço. Os exemplos usam um produto com mínimo de R$ 100,00.</BlocoCab>
        <div className="regp-grupos">
          {CASOS.map(({ caso, titulo, oQueE, nota }) => {
            const kPreco = `${caso}Preco` as const;
            const kTol = `${caso}Tolerancia` as const;
            const preco = c[kPreco];
            const ajustaNossa = caso === "nossa" && preco !== "canal";
            const doMeli = caso !== "nossa";
            const rotulo: Record<PrecoDaOferta, string> = { canal: doMeli ? "O preço dele" : "Preço da planilha", minimo: "O mínimo", tolerancia: t > 0 ? `Mínimo −${pct(t)}` : "Mínimo" };
            return (
              <section key={caso} className={`regp-grupo${c[caso] ? "" : " off"}`}>
                <header>
                  <div className="regp-grupo-tit"><b>{titulo}</b><span>{oQueE}</span></div>
                  <Toggle nome={titulo} checked={c[caso]} onChange={(v) => mudar({ [caso]: v })} />
                </header>
                {simulacao && <div className="regp-regra"><Efeito rotulo={c[caso] ? "Se desligar" : "Se ligar"} e={simulacao.efeitos[caso]} /></div>}
                {c[caso] ? <>
                  <div className="regp-regra">
                    <p className="regp-perg">{doMeli ? "Se o Meli pedir mais que o mínimo, entra com" : "Entra com"}</p>
                    <Segmented
                      options={PRECOS.map((v) => ({ value: v, label: rotulo[v] }))}
                      value={preco}
                      /* Quem desce até a tolerância também a aceita. */
                      onChange={(v) => mudar({ [kPreco]: v, ...(v === "tolerancia" && caso !== "nossa" ? { [kTol]: true } : {}) })}
                    />
                    {nota && preco !== "canal" && <p className="regp-nota">{nota}</p>}
                    {simulacao && PRECOS.filter((v) => v !== preco).map((v) => <Efeito key={v} rotulo={`Com "${rotulo[v]}"`} e={simulacao.efeitos[`${kPreco}:${v}` as CodigoEfeito]} />)}
                  </div>
                  <div className="regp-regra">
                    <p className="regp-perg">{ajustaNossa ? "Se o mínimo não der 5% de desconto" : "Menor preço que aceita"}</p>
                    {preco === "tolerancia"
                      ? <p className="regp-nota">{ajustaNossa ? "Fica fora" : `O ${menos}, o mesmo da oferta`}</p>
                      : <Segmented
                          options={ajustaNossa ? [{ value: "nao", label: "Fica fora" }, { value: "sim", label: "Usa a tolerância" }] : [{ value: "nao", label: "O mínimo" }, { value: "sim", label: `O ${menos}` }]}
                          value={c[kTol] ? "sim" : "nao"}
                          onChange={(v) => mudar({ [kTol]: v === "sim" })}
                        />}
                    {simulacao && preco !== "tolerancia" && <Efeito rotulo={c[kTol] ? "Sem a tolerância" : "Com a tolerância"} e={simulacao.efeitos[kTol]} />}
                  </div>
                  <ul className="regp-exs" aria-label={`Exemplos: ${titulo}`}>
                    {cenasDoCaso(e, caso).map((cn) => (
                      <li key={cn.id}><span>{cn.pede.rotulo} {money(cn.pede.valor)}</span><b className={cn.sai == null ? "fora" : ""}>{cn.resultado}</b></li>
                    ))}
                  </ul>
                </> : <p className="regp-regra regp-nota">Não participa.</p>}
              </section>
            );
          })}
        </div>
      </section>

      <section className="regp-bloco">
        <BlocoCab titulo="Sempre valem">Não dá para desligar.</BlocoCab>
        <ul className="prg-sempre">{SEMPRE.map((x) => <li key={x}>{x}</li>)}</ul>
      </section>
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
  const pl = (n: number, um: string, varios: string) => `${count(n)} ${n === 1 ? um : varios}`;
  const partes = [e.entram && pl(e.entram, "entra", "entram"), e.saem && pl(e.saem, "sai", "saem"), e.precos && pl(e.precos, "muda de preço", "mudam de preço")].filter(Boolean);
  const titulo = `${rotulo}: ${partes.join(" · ") || "nada muda"}`;
  if (!e.exemplos.length) return <p className="regp-ef">{titulo}</p>;
  return (
    <details className="regp-ef"><summary>{titulo}</summary>
      <ul>{e.exemplos.map((x, i) => <li key={i}><span>{x.titulo || x.mlb}</span><b className="num">{x.antes} → {x.depois}</b></li>)}</ul>
    </details>
  );
}

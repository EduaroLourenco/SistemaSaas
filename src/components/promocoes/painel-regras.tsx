"use client";
import * as React from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { money } from "@/lib/format";
import "./painel-regras.css";

/** Em cima de que conta a regra mexe. */
export type Onde = "tabela" | "custo" | "ambas";

export type RegraNoMapa = {
  id: string;
  /** A regra numa frase, com o número dentro: "Aceita oferta do Meli até 5% abaixo da tabela". */
  texto: string;
  onde: Onde;
  ligada: boolean;
  /** Segue valendo mesmo com a raia fora da base (a margem que trava a tabela). */
  vale?: boolean;
  /** Por que não vale, em poucas palavras: "falta custo". */
  nota?: string;
  /** Sem isto, a regra não tem liga e desliga: só mostra o valor. */
  onVirar?: () => void;
};

const RAIAS: { onde: Onde; titulo: string }[] = [
  { onde: "tabela", titulo: "Regras da tabela de preço" },
  { onde: "custo", titulo: "Regras de custo e margem" },
  { onde: "ambas", titulo: "Valem sempre" },
];

/**
 * O painel de regras do topo. Fechado, mostra a base e cada regra na raia em
 * que ela mexe, com liga e desliga ali mesmo; aberto, os detalhes.
 *
 * Cada tela tem o seu, com as regras dela. `escopo` diz até onde ele manda,
 * para ninguém achar que mexer num muda o outro.
 */
export function PainelRegras({ id, titulo, escopo, base, usa, regras, exemplo, mudou, salvando, situacao, onSalvar, onDesfazer, children }: {
  id: string;
  titulo: string;
  escopo: React.ReactNode;
  /** A escolha de onde vem o mínimo. */
  base: React.ReactNode;
  /** Quais raias a base escolhida usa. */
  usa: { tabela: boolean; custo: boolean };
  regras: RegraNoMapa[];
  exemplo?: React.ReactNode;
  /** Há mudança que ainda não foi salva. */
  mudou: boolean;
  salvando: boolean;
  situacao: { texto: string; erro?: boolean } | null;
  onSalvar: () => void;
  onDesfazer: () => void;
  children: React.ReactNode;
}) {
  const chave = `gerizo:painel-regras:${id}`;
  const [aberto, setAberto] = React.useState(false);
  React.useEffect(() => { try { setAberto(localStorage.getItem(chave) === "1"); } catch { /* sem armazenamento: abre fechado */ } }, [chave]);
  const alternar = () => {
    setAberto(!aberto);
    try { localStorage.setItem(chave, aberto ? "0" : "1"); } catch { /* só não lembra */ }
  };
  return (
    <section className={`prg${mudou ? " mudou" : ""}${aberto ? " aberto" : ""}`} aria-label={titulo}>
      <div className="prg-cab">
        <span className="prg-tit">{titulo}</span>
        <span className={`prg-sit${mudou ? " mudou" : ""}`}>{mudou ? "Mudanças não salvas" : "Valendo até você mudar"}</span>
        <button type="button" className="prg-abrir" aria-expanded={aberto} aria-controls={`prg-${id}`} onClick={alternar}>
          {aberto ? "Ocultar detalhes" : "Detalhes"} <ChevronDown size={16} aria-hidden="true" />
        </button>
      </div>
      <p className="prg-escopo">{escopo}</p>
      <div className="prg-topo">
        <div className="prg-mapa">
          <div className="prg-base"><span>Seu preço mínimo vem de onde?</span>{base}</div>
          <div className="prg-raias">
            {RAIAS.map(({ onde, titulo: t }) => {
              const lista = regras.filter((r) => r.onde === onde);
              if (!lista.length) return null;
              const fora = onde !== "ambas" && !usa[onde];
              const trava = fora && lista.some((r) => r.ligada && r.vale);
              const porque = onde === "tabela" ? "o mínimo vem do custo" : "o mínimo vem da tabela";
              return (
                <section key={onde} className={`prg-raia ${onde}${fora ? " fora" : ""}`} aria-label={t}>
                  <h3>{t}</h3>
                  {fora && <p className="prg-raia-sit">{trava ? `Só a margem vale agora, como trava: ${porque}` : `Não valem agora: ${porque}`}</p>}
                  <div className="prg-linhas">{lista.map((r) => <Linha key={r.id} r={r} apagada={fora && !r.vale} />)}</div>
                </section>
              );
            })}
          </div>
        </div>
        {exemplo}
      </div>
      {aberto && <div className="prg-corpo" id={`prg-${id}`}>{children}</div>}
      {(aberto || mudou || situacao) && (
        <div className="prg-pe">
          <span role="status" className={situacao?.erro ? "erro" : "ok"}>{situacao?.texto}</span>
          <Button onClick={onDesfazer} disabled={!mudou || salvando}>Desfazer</Button>
          <Button variant="primary" onClick={onSalvar} disabled={!mudou || salvando}>{salvando ? "Salvando…" : "Aplicar e salvar"}</Button>
        </div>
      )}
    </section>
  );
}

/** Uma regra por linha: a chave à esquerda e a frase, que já diz o que acontece. */
function Linha({ r, apagada }: { r: RegraNoMapa; apagada: boolean }) {
  const cls = `prg-linha${r.ligada ? " on" : ""}${apagada ? " apagada" : ""}${r.onVirar ? "" : " fixa"}`;
  const miolo = (
    <>
      {r.onVirar ? <span className="chave" aria-hidden="true" /> : <span className="ponto" aria-hidden="true" />}
      <span className="tx">{r.texto}{r.nota && <em> · {r.nota}</em>}</span>
    </>
  );
  return r.onVirar
    ? <button type="button" className={cls} aria-pressed={r.ligada} onClick={r.onVirar}>{miolo}</button>
    : <span className={cls}>{miolo}</span>;
}

/* ══ Detalhes ══════════════════════════════════════════════ */

/** Um ajuste dos detalhes: o título, a chave, o controle e um exemplo com números. */
export function Cartao({ titulo, chave, exemplo, efeito, off, aviso, children }: {
  titulo: React.ReactNode;
  chave?: React.ReactNode;
  exemplo?: React.ReactNode;
  /** O que muda na lista de agora, por último. */
  efeito?: React.ReactNode;
  off?: boolean;
  aviso?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className={`prg-cartao${off ? " off" : ""}`}>
      <div className="prg-cartao-cab"><b>{titulo}</b>{chave}</div>
      {children}
      {exemplo && <p className={`prg-exl${aviso ? " aviso" : ""}`}>{exemplo}</p>}
      {efeito}
    </div>
  );
}

/** O campo dentro da frase: "Aceita até [5] % abaixo do mínimo". */
export const Frase = ({ antes, depois, larga, children }: { antes: string; depois?: string; larga?: boolean; children: React.ReactNode }) => (
  <label className={`prg-frase${larga ? " larga" : ""}`}><span>{antes}</span>{children}{depois && <span>{depois}</span>}</label>
);

/** Cabeçalho de um bloco dos detalhes. */
export const BlocoCab = ({ titulo, children }: { titulo: string; children?: React.ReactNode }) => (
  <header className="prg-dt-cab"><h3>{titulo}</h3>{children && <p>{children}</p>}</header>
);

/* ══ Exemplo animado ══════════════════════════════════════════ */

export type CenaExemplo = {
  id: string;
  /** O botão da cena: "Pede R$ 120". */
  titulo: string;
  pede: { valor: number; rotulo: string };
  marcas: { valor: number; rotulo: string; trava?: boolean }[];
  faixa?: { de: number; ate: number; rotulo: string } | null;
  /** Nulo: fica fora. */
  sai: number | null;
  /** O que aconteceu, em uma frase com os números: "O Meli pediu R$ 118,00, acima do seu mínimo de R$ 100,00." */
  conta: string;
  resultado: string;
};

/**
 * Uma cena por vez: o pedido cai na régua, o mínimo e a tolerância aparecem e o
 * preço anda até onde as regras deixam. Passa sozinho; tocar numa cena para.
 */
export function ExemploAnimado({ cenas, topo }: { cenas: CenaExemplo[]; topo?: React.ReactNode }) {
  const [i, setI] = React.useState(0);
  const [preso, setPreso] = React.useState(false);
  const n = cenas.length;
  const k = n ? Math.min(i, n - 1) : 0;
  React.useEffect(() => {
    if (preso || n < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setTimeout(() => setI((k + 1) % n), 9000);
    return () => window.clearTimeout(t);
  }, [k, n, preso]);
  if (!n) return null;
  const c = cenas[k];
  /* Uma escala para todas as cenas: trocar de cena não mexe no mínimo. */
  const vs = cenas.flatMap((x) => [x.pede.valor, ...(x.sai == null ? [] : [x.sai]), ...x.marcas.map((m) => m.valor), ...(x.faixa ? [x.faixa.de] : [])]);
  const lo = Math.min(...vs) * 0.96, hi = Math.max(...vs) * 1.03;
  const f = (v: number) => Math.min(1, Math.max(0, (v - lo) / (hi - lo || 1)));
  const x = (v: number) => `${(f(v) * 100).toFixed(2)}%`;
  const lado = (v: number) => (f(v) > 0.78 ? " dir" : f(v) < 0.22 ? " esq" : "");
  const assinatura = JSON.stringify(c);
  return (
    <figure className="prg-ex">
      {topo}
      {n > 1 && (
        <div className="prg-cenas" role="group" aria-label="Cenas do exemplo">
          {cenas.map((cc, j) => (
            <button key={cc.id} type="button" aria-pressed={j === k} onClick={() => { setI(j); setPreso(true); }}>{cc.titulo}</button>
          ))}
        </div>
      )}
      <p key={`c${assinatura}`} className="prg-conta">{c.conta}</p>
      <div className="prg-palco" key={assinatura}>
        <span className="prg-eixo" />
        {c.faixa && c.faixa.ate > c.faixa.de && (
          <span className="prg-faixa" style={{ left: x(c.faixa.de), width: `calc(${x(c.faixa.ate)} - ${x(c.faixa.de)})` }}><em>{c.faixa.rotulo}</em></span>
        )}
        {c.marcas.map((m, j) => (
          <span key={j} className={`prg-marca${m.trava ? " trava" : ""}${j % 2 ? " baixo" : ""}${lado(m.valor)}`} style={{ left: x(m.valor), animationDelay: `${0.6 + j * 0.35}s` }}>
            <span className="rot"><em>{m.rotulo}</em><b className="num">{money(m.valor)}</b></span>
          </span>
        ))}
        <span className={`prg-pede${lado(c.pede.valor)}`} style={{ left: x(c.pede.valor) }}><span className="rot"><em>{c.pede.rotulo}</em><b className="num">{money(c.pede.valor)}</b></span></span>
        <span className={`prg-ponto${c.sai == null ? " fora" : ""}`} style={{ "--de": x(c.pede.valor), "--ate": x(c.sai ?? c.pede.valor) } as React.CSSProperties} />
      </div>
      <figcaption key={`r${assinatura}`} className={`prg-res${c.sai == null ? " fora" : ""}`} aria-live="polite">{c.resultado}</figcaption>
    </figure>
  );
}

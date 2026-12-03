"use client";
import * as React from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import "./painel-regras.css";

export type ResumoRegra = { rotulo: string; valor: string; nota?: string; tom?: "fora" | "aumento" | "aviso" };

/**
 * O painel de regras do topo: fecha, abre e, fechado, diz o que está valendo.
 *
 * Cada tela tem o seu, com as regras dela. `escopo` diz até onde ele manda,
 * para ninguém achar que mexer num muda o outro.
 */
export function PainelRegras({ id, titulo, escopo, resumo, mudou, salvando, situacao, onSalvar, onDesfazer, children }: {
  id: string;
  titulo: string;
  escopo: React.ReactNode;
  resumo: ResumoRegra[];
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
    <section className={`prg${mudou ? " mudou" : ""}`} aria-label={titulo}>
      <button type="button" className="prg-cab" aria-expanded={aberto} aria-controls={`prg-${id}`} onClick={alternar}>
        <span className="prg-tit">{titulo}</span>
        <span className={`prg-sit${mudou ? " mudou" : ""}`}>{mudou ? "Mudanças não salvas" : "Valendo até você mudar"}</span>
        <span className="prg-abrir">{aberto ? "Ocultar" : "Abrir"} <ChevronDown size={16} aria-hidden="true" /></span>
      </button>
      <p className="prg-escopo">{escopo}</p>
      <dl className="prg-resumo">
        {resumo.map((r) => (
          <div key={r.rotulo} className={r.tom}><dt>{r.rotulo}</dt><dd>{r.valor}</dd>{r.nota && <dd className="nota">{r.nota}</dd>}</div>
        ))}
      </dl>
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

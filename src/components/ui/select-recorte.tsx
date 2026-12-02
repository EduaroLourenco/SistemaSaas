"use client";

import { SeletorCanais } from "@/components/ui/seletor-canais";
import type { GrupoRecorte } from "@/lib/recorte";

/**
 * Seletor de canais e contas no formato da URL: "a,conta:b", vazio é todos.
 * O link antigo, com um canal só, continua valendo.
 */
export function SelectRecorte({
  grupos,
  valor,
  onChange,
  className,
}: {
  grupos: GrupoRecorte[];
  valor: string;
  onChange: (valor: string) => void;
  className?: string;
}) {
  return (
    <SeletorCanais
      grupos={grupos}
      selecionados={valor ? valor.split(",") : []}
      aoAplicar={(v) => onChange(v.join(","))}
      className={className}
    />
  );
}

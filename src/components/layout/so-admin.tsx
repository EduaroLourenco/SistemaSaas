"use client";

import * as React from "react";
import { useDemoMode } from "@/lib/demo/runtime";
import { COOKIE_AREAS, areaDaRota, areasDoCookie } from "@/lib/acesso-areas";

const semAssinatura = () => () => {};
const prefixo = `${COOKIE_AREAS}=`;
const ler = () => document.cookie.split("; ").find((c) => c.startsWith(prefixo))?.slice(prefixo.length) ?? null;
const servidor = () => null;

/** Filtro de links: a demonstração mostra tudo, o sistema só as áreas que a pessoa abre. */
export function useRotaVisivel() {
  const demo = useDemoMode();
  const valor = React.useSyncExternalStore(semAssinatura, ler, servidor);
  return React.useCallback((href: string) => {
    if (demo) return true;
    const area = areaDaRota(href);
    return !area || !areasDoCookie(valor).includes(area);
  }, [demo, valor]);
}

/** Mostra o conteúdo só para quem pode abrir `rota`. */
export function SeAbre({ rota, children, senao = null }: { rota: string; children: React.ReactNode; senao?: React.ReactNode }) {
  return <>{useRotaVisivel()(rota) ? children : senao}</>;
}

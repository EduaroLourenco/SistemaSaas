"use client";

import * as React from "react";
import { useDemoMode } from "@/lib/demo/runtime";
import { COOKIE_ADMIN, rotaDoAdmin } from "@/lib/acesso-admin";

const semAssinatura = () => () => {};
const ler = () => document.cookie.split("; ").includes(`${COOKIE_ADMIN}=1`);
const servidor = () => false;

/** Filtro de links: a demonstração mostra tudo, o sistema só o que a pessoa abre. */
export function useRotaVisivel() {
  const demo = useDemoMode();
  const admin = React.useSyncExternalStore(semAssinatura, ler, servidor);
  const tudo = demo || admin;
  return React.useCallback((href: string) => tudo || !rotaDoAdmin(href), [tudo]);
}

/** Mostra o conteúdo só para quem pode abrir `rota`. */
export function SeAbre({ rota, children, senao = null }: { rota: string; children: React.ReactNode; senao?: React.ReactNode }) {
  return <>{useRotaVisivel()(rota) ? children : senao}</>;
}

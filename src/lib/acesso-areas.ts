/**
 * As áreas do menu que cada pessoa vê ou não (db/54).
 *
 * O papel decide o que a pessoa FAZ; isto decide só o que ela VÊ. As áreas
 * fechadas (Automações e Tráfego pago) só abrem para o admin da plataforma
 * e para quem ele liberar na tela Equipe.
 *
 * Quem decide é o banco, no proxy. O cookie só esconde os links.
 * As listas espelham `areas_conhecidas()` e `areas_restritas()` do db/54.
 */
export const COOKIE_AREAS = "gerizo_bloqueio";

export type Area =
  | "envios" | "pedidos" | "trafego" | "promocoes" | "automacoes"
  | "mercado-livre" | "financeiro" | "conversa" | "vendas" | "produtos";

/** Na ordem do menu. `rotas` vale para a tela e para as APIs só dela. */
export const AREAS_DE_ACESSO: { area: Area; rotulo: string; restrita?: true; rotas: string[] }[] = [
  { area: "envios", rotulo: "Envios", rotas: ["/mercado-livre/envios", "/api/envios"] },
  { area: "pedidos", rotulo: "Pedidos", rotas: ["/mercado-livre/pedidos", "/api/pedidos"] },
  { area: "trafego", rotulo: "Tráfego pago", restrita: true, rotas: ["/anuncios/trafego-pago"] },
  { area: "promocoes", rotulo: "Promoções", rotas: ["/planejamento", "/promocoes", "/anuncios/preco-ideal", "/api/planejamento", "/api/promocoes"] },
  { area: "automacoes", rotulo: "Automações de promoção", restrita: true, rotas: ["/automacoes", "/api/automacoes"] },
  { area: "mercado-livre", rotulo: "Mercado Livre", rotas: ["/mercado-livre", "/anuncios/analise", "/anuncios/tipo", "/anuncios/catalogo", "/relatorios/apresentacao"] },
  { area: "financeiro", rotulo: "Financeiro", rotas: ["/financeiro", "/api/financeiro"] },
  { area: "conversa", rotulo: "Conversar", rotas: ["/conversa", "/api/conversa"] },
  { area: "vendas", rotulo: "Vendas", rotas: ["/vendas"] },
  { area: "produtos", rotulo: "Produtos e preços", rotas: ["/produtos", "/api/precificacao", "/api/faixas"] },
];

export const AREAS_RESTRITAS: Area[] = AREAS_DE_ACESSO.filter((a) => a.restrita).map((a) => a.area);

/** Hoje é a tela para onde quem é barrado volta: nunca fecha. */
const LIVRES = ["/vendas/dia"];

const casa = (caminho: string, r: string) => caminho === r || caminho.startsWith(`${r}/`);

/** A área de um endereço; a rota mais longa ganha (/mercado-livre/envios é Envios). */
export function areaDaRota(href: string): Area | null {
  const caminho = href.split(/[?#]/)[0];
  if (LIVRES.some((r) => casa(caminho, r))) return null;
  let achada: Area | null = null;
  let tamanho = 0;
  for (const a of AREAS_DE_ACESSO) {
    for (const r of a.rotas) {
      if (r.length > tamanho && casa(caminho, r)) { achada = a.area; tamanho = r.length; }
    }
  }
  return achada;
}

/** Valor do cookie: as áreas fechadas separadas por ponto, ou "nenhuma". */
export const cookieDeAreas = (bloqueadas: Area[]) => (bloqueadas.length ? bloqueadas.join(".") : "nenhuma");

/** Sem cookie, fecha as restritas: é o que vale para quase todo mundo. */
export function areasDoCookie(valor: string | null | undefined): Area[] {
  if (!valor) return AREAS_RESTRITAS;
  if (valor === "nenhuma") return [];
  return decodeURIComponent(valor).split(".") as Area[];
}

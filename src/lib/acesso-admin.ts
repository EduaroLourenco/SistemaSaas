/**
 * Telas e APIs só do admin da plataforma (`usuarios.admin_plataforma`):
 * automação de promoção e tráfego pago. O preenchimento de planilha não entra.
 *
 * Quem decide é o banco, no proxy. O cookie só esconde os links.
 */
export const COOKIE_ADMIN = "gerizo_admin";

const SO_ADMIN = ["/automacoes", "/api/automacoes", "/anuncios/trafego-pago"];

export function rotaDoAdmin(href: string) {
  const caminho = href.split(/[?#]/)[0];
  return SO_ADMIN.some((r) => caminho === r || caminho.startsWith(`${r}/`));
}

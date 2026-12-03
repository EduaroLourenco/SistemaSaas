import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_ADMIN, rotaDoAdmin } from "./acesso-admin";

const VALIDADE_MS = 60_000;
const memoria = new Map<string, { admin: boolean; ate: number }>();

type ComRpc = { rpc: (nome: string) => PromiseLike<{ data: unknown; error: { message: string } | null }> };

/** true, false ou null quando o banco não respondeu. */
async function ehAdmin(sb: ComRpc, usuario: string): Promise<boolean | null> {
  const guardado = memoria.get(usuario);
  if (guardado && guardado.ate > Date.now()) return guardado.admin;
  const { data, error } = await sb.rpc("eh_admin_plataforma");
  if (error) return guardado ? guardado.admin : null;
  if (memoria.size > 5_000) memoria.clear();
  memoria.set(usuario, { admin: data === true, ate: Date.now() + VALIDADE_MS });
  return data === true;
}

/** Devolve a resposta de bloqueio, ou null quando a requisição pode seguir. */
export async function barrarForaDoAdmin(req: NextRequest, sb: ComRpc, usuario: string, resposta: NextResponse): Promise<NextResponse | null> {
  const caminho = req.nextUrl.pathname;
  const ehApi = caminho.startsWith("/api/");
  const protegida = rotaDoAdmin(caminho);
  /* Nas demais APIs não há o que decidir: a moldura se ajusta na navegação. */
  if (ehApi && !protegida) return null;

  const admin = await ehAdmin(sb, usuario).catch(() => null);
  const marcado = req.cookies.get(COOKIE_ADMIN)?.value === "1";
  const marcar = (r: NextResponse) => {
    if (admin === true && !marcado) r.cookies.set(COOKIE_ADMIN, "1", { path: "/", sameSite: "lax", secure: req.nextUrl.protocol === "https:" });
    if (admin === false && marcado) r.cookies.delete(COOKIE_ADMIN);
    return r;
  };
  if (!protegida || admin === true) {
    marcar(resposta);
    return null;
  }
  /* Sem saber quem é, não abre. */
  const bloqueio = admin === null
    ? ehApi
      ? NextResponse.json({ erro: "Não foi possível conferir seu acesso." }, { status: 503 })
      : new NextResponse("Não foi possível conferir seu acesso. Tente de novo.", { status: 503 })
    : ehApi
      ? NextResponse.json({ erro: "Seu acesso não inclui esta área.", codigo: "modulo_bloqueado" }, { status: 403 })
      : NextResponse.redirect(new URL("/vendas/dia", req.url));
  /* Leva junto a sessão renovada nesta mesma requisição. */
  resposta.cookies.getAll().forEach((c) => bloqueio.cookies.set(c));
  return marcar(bloqueio);
}

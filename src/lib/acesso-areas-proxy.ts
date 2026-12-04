import { NextResponse, type NextRequest } from "next/server";
import { AREAS_RESTRITAS, COOKIE_AREAS, areaDaRota, cookieDeAreas, type Area } from "./acesso-areas";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALIDADE_MS = 30_000;
const memoria = new Map<string, { areas: Area[]; ate: number }>();

type ComRpc = {
  rpc: (nome: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
};

const ausente = (c?: string) => c === "PGRST202" || c === "42883";

/** As áreas fechadas para a pessoa na empresa aberta, ou null quando o banco não respondeu. */
async function bloqueadas(sb: ComRpc, usuario: string, operacao: string | undefined): Promise<Area[] | null> {
  const op = operacao && UUID.test(operacao) ? operacao : null;
  const chave = `${usuario}|${op ?? ""}`;
  const guardado = memoria.get(chave);
  if (guardado && guardado.ate > Date.now()) return guardado.areas;

  let areas: Area[];
  const r = await sb.rpc("areas_bloqueadas", { p_operacao: op });
  if (!r.error) areas = Array.isArray(r.data) ? (r.data as Area[]) : AREAS_RESTRITAS;
  else if (ausente(r.error.code)) {
    /* db/54 ainda não aplicada: só o admin da plataforma abre as restritas. */
    const a = await sb.rpc("eh_admin_plataforma");
    if (a.error) return guardado ? guardado.areas : null;
    areas = a.data === true ? [] : AREAS_RESTRITAS;
  } else return guardado ? guardado.areas : null;

  if (memoria.size > 5_000) memoria.clear();
  memoria.set(chave, { areas, ate: Date.now() + VALIDADE_MS });
  return areas;
}

/** Devolve a resposta de bloqueio, ou null quando a requisição pode seguir. */
export async function barrarForaDaArea(req: NextRequest, sb: ComRpc, usuario: string, resposta: NextResponse): Promise<NextResponse | null> {
  const caminho = req.nextUrl.pathname;
  const ehApi = caminho.startsWith("/api/");
  const area = areaDaRota(caminho);
  /* API fora das áreas: nada a decidir, e o cookie se ajusta na navegação. */
  if (ehApi && !area) return null;

  const areas = await bloqueadas(sb, usuario, req.cookies.get("operacao")?.value).catch(() => null);
  const marcar = (r: NextResponse) => {
    /* O cookie de antes da 54: só escondia links, e ninguém mais lê. */
    if (req.cookies.get("gerizo_admin")) r.cookies.delete("gerizo_admin");
    if (areas && req.cookies.get(COOKIE_AREAS)?.value !== cookieDeAreas(areas)) {
      r.cookies.set(COOKIE_AREAS, cookieDeAreas(areas), { path: "/", sameSite: "lax", secure: req.nextUrl.protocol === "https:" });
    }
    return r;
  };
  if (!area || (areas && !areas.includes(area))) {
    marcar(resposta);
    return null;
  }
  /* Sem saber quem é, a área não abre. */
  const bloqueio = !areas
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

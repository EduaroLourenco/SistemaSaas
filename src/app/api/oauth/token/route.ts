import { NextResponse, type NextRequest } from "next/server";
import { assinar, conferir, origemDe, pkceConfere, recursoDe, resumo } from "@/lib/mcp/oauth";

const SEM_CACHE = { "Cache-Control": "no-store" };
const ACESSO_S = 3600;
const RENOVACAO_S = 60 * 86400;

const falha = (error: string) => NextResponse.json({ error }, { status: 400, headers: SEM_CACHE });

/** Troca o código (com PKCE) ou a renovação por um token de acesso ao /api/mcp. */
export async function POST(req: NextRequest) {
  const tipo = req.headers.get("content-type") ?? "";
  const p: Record<string, unknown> = tipo.includes("json")
    ? await req.json().catch(() => ({}))
    : Object.fromEntries(await req.formData().catch(() => new FormData()));

  let usuario: string | undefined;
  if (p.grant_type === "authorization_code") {
    const c = conferir<{ u: string; r: string; ch: string; ci: string }>(String(p.code ?? ""), "codigo");
    if (!c || c.r !== p.redirect_uri || !pkceConfere(p.code_verifier, c.ch)) return falha("invalid_grant");
    if (p.client_id && resumo(String(p.client_id)) !== c.ci) return falha("invalid_grant");
    usuario = c.u;
  } else if (p.grant_type === "refresh_token") {
    usuario = conferir<{ u: string }>(String(p.refresh_token ?? ""), "renovacao")?.u;
    if (!usuario) return falha("invalid_grant");
  } else {
    return falha("unsupported_grant_type");
  }

  const res = recursoDe(origemDe(req.headers));
  return NextResponse.json(
    {
      access_token: assinar("acesso", { u: usuario, res }, ACESSO_S),
      token_type: "Bearer",
      expires_in: ACESSO_S,
      refresh_token: assinar("renovacao", { u: usuario }, RENOVACAO_S),
      scope: "gerizo",
    },
    { headers: SEM_CACHE }
  );
}

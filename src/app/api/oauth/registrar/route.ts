import { NextResponse, type NextRequest } from "next/server";
import { assinar, retornoAceito } from "@/lib/mcp/oauth";

/**
 * Registro dinâmico (RFC 7591). O `client_id` é a própria lista de retornos,
 * assinada — nada fica gravado, e a autorização confere o retorno contra ela.
 */
export async function POST(req: NextRequest) {
  const p = await req.json().catch(() => null);
  const uris: unknown = p?.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || !uris.every((u) => typeof u === "string" && retornoAceito(u))) {
    return NextResponse.json(
      { error: "invalid_redirect_uri", error_description: "Só ChatGPT, Claude ou localhost." },
      { status: 400 }
    );
  }
  const nome = typeof p.client_name === "string" ? p.client_name.slice(0, 60) : undefined;
  return NextResponse.json(
    {
      client_id: assinar("cliente", { r: uris, n: nome }),
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: nome,
      redirect_uris: uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { status: 201 }
  );
}

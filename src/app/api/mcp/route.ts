import { NextResponse, type NextRequest } from "next/server";
import { conferir, origemDe, recursoDe } from "@/lib/mcp/oauth";
import { CATALOGO, chamar } from "@/lib/mcp/ferramentas";

export const dynamic = "force-dynamic";

/**
 * Servidor MCP da Gerizo (HTTP "streamable", resposta JSON simples, sem SSE).
 *
 * É por aqui que o ChatGPT lê os dados e pede ações. Sem token válido, 401
 * com o endereço dos metadados: é isso que dispara o login OAuth do lado dele.
 */

const VERSOES = ["2025-06-18", "2025-03-26", "2024-11-05"];
/* Resposta grande demais trava a conversa do outro lado. */
const TETO = 150_000;

const INSTRUCOES =
  "Gerizo: vendas, anúncios, preços, promoções e estoque das empresas de quem conectou. " +
  "Comece por listar_empresas e contexto_operacao; confira `sincronizacoes` antes de concluir sobre dado recente. " +
  "Para o agora, use meli_consultar. aceitar_promocoes escreve no Mercado Livre: só com pedido explícito de aceite pela API, e só nas contas que listar_empresas mostra como liberadas.";

type Mensagem = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

export async function POST(req: NextRequest) {
  const origem = origemDe(req.headers);
  const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const quem = conferir<{ u: string; res: string }>(bearer, "acesso");
  if (!quem || quem.res !== recursoDe(origem)) {
    return NextResponse.json(
      { error: "invalid_token" },
      { status: 401, headers: { "WWW-Authenticate": `Bearer resource_metadata="${origem}/.well-known/oauth-protected-resource"` } }
    );
  }

  let corpo: Mensagem | Mensagem[];
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido" } }, { status: 400 });
  }
  const lote = Array.isArray(corpo);
  const mensagens: Mensagem[] = Array.isArray(corpo) ? corpo : [corpo];
  const respostas = (await Promise.all(mensagens.map((m) => responder(m, quem.u)))).filter(Boolean);
  if (!respostas.length) return new NextResponse(null, { status: 202 });
  return NextResponse.json(lote ? respostas : respostas[0]);
}

export function GET() {
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}

async function responder(m: Mensagem, uid: string) {
  /* Notificação (sem id) não tem resposta. */
  if (!m || m.id === undefined || m.id === null) return null;
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id: m.id, result });
  switch (m.method) {
    case "initialize": {
      const pedida = String(m.params?.protocolVersion ?? "");
      return ok({
        protocolVersion: VERSOES.includes(pedida) ? pedida : VERSOES[0],
        capabilities: { tools: {} },
        serverInfo: { name: "gerizo", version: "1.0.0" },
        instructions: INSTRUCOES,
      });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: CATALOGO });
    case "tools/call": {
      const nome = String(m.params?.name ?? "");
      const args = (m.params?.arguments ?? {}) as Record<string, unknown>;
      try {
        let texto = JSON.stringify(await chamar(uid, nome, args)) ?? "null";
        if (texto.length > TETO) texto = texto.slice(0, TETO) + ` …[cortado: ${texto.length} caracteres; peça menos linhas ou colunas]`;
        return ok({ content: [{ type: "text", text: texto }] });
      } catch (e) {
        console.error("[mcp]", nome, e);
        return ok({ content: [{ type: "text", text: e instanceof Error ? e.message : "erro" }], isError: true });
      }
    }
    default:
      return { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: `Método não suportado: ${m.method}` } };
  }
}

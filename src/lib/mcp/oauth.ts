import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Login do ChatGPT (e de outro cliente MCP) na Gerizo, sem tabela nova.
 *
 * Cliente registrado, código de autorização e tokens são JSON assinado com
 * HMAC: o servidor não guarda nada e confere tudo pela assinatura. A chave
 * deriva da service role, que já vive só no servidor — nenhuma variável nova
 * para configurar. Trocar a service role derruba todas as conexões, e é
 * também o jeito de revogar todas de uma vez.
 *
 * ponytail: sem lista de revogação; token de acesso vale 1 h e a renovação
 * 60 dias. Revogar uma pessoa só = tirá-la da empresa (o RLS corta o dado).
 */

type Tipo = "cliente" | "codigo" | "acesso" | "renovacao";

function chave() {
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) throw new Error("SUPABASE_SERVICE_ROLE_KEY ausente");
  return createHmac("sha256", base).update("gerizo-mcp-v1").digest();
}

const mac = (corpo: string) => createHmac("sha256", chave()).update(corpo).digest("base64url");

export function assinar(tipo: Tipo, dados: Record<string, unknown>, segundos?: number) {
  const exp = segundos ? Math.floor(Date.now() / 1000) + segundos : undefined;
  const corpo = Buffer.from(JSON.stringify({ ...dados, t: tipo, exp })).toString("base64url");
  return `${corpo}.${mac(corpo)}`;
}

/** O conteúdo, se a assinatura confere, o tipo é o pedido e não venceu; senão null. */
export function conferir<T>(token: string | null | undefined, tipo: Tipo): T | null {
  const [corpo, assinatura, sobra] = String(token ?? "").split(".");
  if (!corpo || !assinatura || sobra !== undefined) return null;
  const a = Buffer.from(assinatura);
  const b = Buffer.from(mac(corpo));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const d = JSON.parse(Buffer.from(corpo, "base64url").toString());
    if (d.t !== tipo || (d.exp && d.exp < Date.now() / 1000)) return null;
    return d as T;
  } catch {
    return null;
  }
}

export const resumo = (s: string) => createHash("sha256").update(s).digest("base64url").slice(0, 22);

export const pkceConfere = (verificador: unknown, desafio: string) =>
  typeof verificador === "string" && createHash("sha256").update(verificador).digest("base64url") === desafio;

/** Endereço público desta Gerizo, como quem chamou o enxerga. */
export function origemDe(h: Headers) {
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto")?.split(",")[0] ?? (/^(localhost|127\.)/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

export const recursoDe = (origem: string) => `${origem}/api/mcp`;

/**
 * Para onde o código pode voltar: só para o ChatGPT e o Claude, ou para a
 * própria máquina (inspetor MCP). Qualquer outro destino seria entregar o
 * acesso a quem montou o link.
 */
export function retornoAceito(uri: unknown) {
  try {
    const u = new URL(String(uri));
    if (u.protocol === "https:") return ["chatgpt.com", "chat.openai.com", "claude.ai", "claude.com"].includes(u.hostname);
    return u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname);
  } catch {
    return false;
  }
}

export type Cliente = { r: string[]; n?: string };

/**
 * Pedido de autorização conferido. Usado ao mostrar a tela e de novo ao
 * aprovar, porque os campos voltam do navegador e podem ter sido trocados.
 */
export function lerPedido(p: Record<string, string | undefined>, origem: string) {
  const cliente = conferir<Cliente>(p.client_id, "cliente");
  if (!cliente || !p.redirect_uri || !cliente.r.includes(p.redirect_uri)) {
    return { invalido: "Aplicativo ou endereço de retorno não reconhecido." } as const;
  }
  const volta = (erro: string) => {
    const u = new URL(p.redirect_uri!);
    u.searchParams.set("error", erro);
    if (p.state) u.searchParams.set("state", p.state);
    u.searchParams.set("iss", origem);
    return { devolver: u.toString() } as const;
  };
  if (p.response_type !== "code") return volta("unsupported_response_type");
  if (!p.code_challenge || p.code_challenge_method !== "S256") return volta("invalid_request");
  if (p.resource && p.resource.replace(/\/+$/, "") !== recursoDe(origem)) return volta("invalid_target");
  return { cliente, campos: p } as const;
}

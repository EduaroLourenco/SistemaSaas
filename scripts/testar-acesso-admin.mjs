/**
 * Automação de promoção e tráfego pago só abrem para o admin da plataforma.
 *
 * Roda: node scripts/testar-acesso-admin.mjs
 */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "../node_modules/jiti/lib/jiti.mjs";

const raiz = fileURLToPath(new URL("../", import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(raiz, "src") }, interopDefault: true });
const { NextRequest, NextResponse } = await jiti.import("next/server");
const { barrarForaDoAdmin: barrar } = await jiti.import(path.join(raiz, "src/lib/acesso-admin-proxy.ts"));

let usuario = 0;
async function pedir(caminho, data, { error = null, cookie = "" } = {}) {
  const resposta = NextResponse.next();
  const req = new NextRequest(`https://app.test${caminho}`, { headers: { cookie } });
  return { b: await barrar(req, { rpc: async () => ({ data, error }) }, `u${++usuario}`, resposta), resposta };
}

for (const c of ["/automacoes", "/automacoes/regras", "/anuncios/trafego-pago"]) {
  const { b } = await pedir(c, false);
  assert.equal(b.status, 307, c);
  assert.equal(new URL(b.headers.get("location")).pathname, "/vendas/dia");
  const eu = await pedir(c, true);
  assert.equal(eu.b, null, c);
  assert.equal(eu.resposta.cookies.get("gerizo_admin")?.value, "1");
}
for (const c of ["/api/automacoes/robo", "/api/automacoes/enviar", "/api/automacoes/sugestoes"]) {
  assert.equal((await pedir(c, false)).b.status, 403, c);
  assert.equal((await pedir(c, true)).b, null, c);
}
for (const c of ["/promocoes/processar", "/api/promocoes/processar", "/api/promocoes/piso", "/planejamento", "/anuncios/analise", "/automacoes-x"]) {
  assert.equal((await pedir(c, false)).b, null, `${c} continua para todos`);
}
/* O cookie não abre nada sozinho, e some de quem não é admin. */
assert.equal((await pedir("/automacoes", false, { cookie: "gerizo_admin=1" })).b.status, 307);
assert.match((await pedir("/vendas/dia", false, { cookie: "gerizo_admin=1" })).resposta.headers.get("set-cookie") ?? "", /gerizo_admin=;/);
/* Sem resposta do banco: a área fecha, o resto do sistema segue. */
const fora = { error: { message: "tempo" } };
assert.equal((await pedir("/automacoes", null, fora)).b.status, 503);
assert.equal((await pedir("/api/automacoes/robo", null, fora)).b.status, 503);
assert.equal((await pedir("/vendas/dia", null, fora)).b, null);

console.log("acesso admin: ok");

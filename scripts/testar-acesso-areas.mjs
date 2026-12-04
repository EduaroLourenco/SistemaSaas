/**
 * O que cada pessoa vê: áreas por pessoa (db/54), trava no proxy.
 *
 * Roda: node scripts/testar-acesso-areas.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "../node_modules/jiti/lib/jiti.mjs";

const raiz = fileURLToPath(new URL("../", import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(raiz, "src") }, interopDefault: true });
const { NextRequest, NextResponse } = await jiti.import("next/server");
const { barrarForaDaArea: barrar } = await jiti.import(path.join(raiz, "src/lib/acesso-areas-proxy.ts"));
const { areaDaRota, areasDoCookie, AREAS_DE_ACESSO, AREAS_RESTRITAS } = await jiti.import(path.join(raiz, "src/lib/acesso-areas.ts"));

/* A rota mais longa ganha; Hoje nunca fecha. */
for (const [rota, area] of [
  ["/mercado-livre/envios", "envios"], ["/mercado-livre/pedidos?x=1", "pedidos"], ["/mercado-livre", "mercado-livre"],
  ["/automacoes/regras", "automacoes"], ["/api/automacoes/robo", "automacoes"], ["/anuncios/trafego-pago", "trafego"],
  ["/promocoes/processar", "promocoes"], ["/api/promocoes/piso", "promocoes"], ["/financeiro/custos", "financeiro"],
  ["/vendas/mtd", "vendas"], ["/vendas/dia", null], ["/automacoes-x", null], ["/equipe", null], ["/api/vendas", null],
]) assert.equal(areaDaRota(rota), area, rota);

/* As listas do banco são as mesmas do código. */
const sql = fs.readFileSync(path.join(raiz, "db/54_areas_por_pessoa.sql"), "utf8");
const doSql = (nome) => sql.match(new RegExp(`function ${nome}\\(\\)[\\s\\S]*?array\\[([^\\]]+)\\]`))[1].split(",").map((s) => s.trim().replace(/'/g, ""));
assert.deepEqual(doSql("areas_conhecidas").sort(), AREAS_DE_ACESSO.map((a) => a.area).sort());
assert.deepEqual(doSql("areas_restritas").sort(), [...AREAS_RESTRITAS].sort());

let usuario = 0;
async function pedir(caminho, bloqueadas, { error = null, cookie = "", admin = false } = {}) {
  const resposta = NextResponse.next();
  const req = new NextRequest(`https://app.test${caminho}`, { headers: { cookie } });
  const rpc = async (nome) => (nome === "areas_bloqueadas" ? { data: bloqueadas, error } : { data: admin, error: null });
  return { b: await barrar(req, { rpc }, `u${++usuario}`, resposta), resposta };
}
const fechadas = ["automacoes", "trafego"];

/* Como antes para quem não foi liberado: as restritas fecham, o resto abre. */
for (const c of ["/automacoes", "/automacoes/regras", "/anuncios/trafego-pago"]) {
  const { b } = await pedir(c, fechadas);
  assert.equal(b.status, 307, c);
  assert.equal(new URL(b.headers.get("location")).pathname, "/vendas/dia");
  assert.equal((await pedir(c, [])).b, null, c);
}
assert.equal((await pedir("/api/automacoes/robo", fechadas)).b.status, 403);
for (const c of ["/promocoes/processar", "/api/promocoes/piso", "/planejamento", "/financeiro", "/vendas/dia"]) {
  assert.equal((await pedir(c, fechadas)).b, null, `${c} continua`);
}
/* Liberado para uma pessoa: abre a área dela, e só a dela. */
assert.equal((await pedir("/automacoes", ["trafego"])).b, null);
assert.equal((await pedir("/anuncios/trafego-pago", ["trafego"])).b.status, 307);
/* Área comum escondida fecha tela e API. */
assert.equal((await pedir("/financeiro/custos", [...fechadas, "financeiro"])).b.status, 307);
assert.equal((await pedir("/api/financeiro/x", [...fechadas, "financeiro"])).b.status, 403);
assert.equal((await pedir("/vendas/dia", [...fechadas, "vendas"])).b, null, "Hoje nunca fecha");

/* O cookie leva as áreas fechadas, e não abre nada sozinho. */
const { resposta } = await pedir("/vendas/dia", fechadas);
assert.equal(resposta.cookies.get("gerizo_bloqueio")?.value, "automacoes.trafego");
assert.equal((await pedir("/vendas/dia", [])).resposta.cookies.get("gerizo_bloqueio")?.value, "nenhuma");
assert.equal((await pedir("/automacoes", fechadas, { cookie: "gerizo_bloqueio=nenhuma" })).b.status, 307);
assert.match((await pedir("/vendas/dia", fechadas, { cookie: "gerizo_admin=1" })).resposta.headers.get("set-cookie") ?? "", /gerizo_admin=;/);
assert.deepEqual(areasDoCookie(null), AREAS_RESTRITAS);
assert.deepEqual(areasDoCookie("nenhuma"), []);

/* Sem a db/54: só o admin da plataforma abre as restritas. */
const sem54 = { error: { code: "PGRST202", message: "sem função" } };
assert.equal((await pedir("/automacoes", null, sem54)).b.status, 307);
assert.equal((await pedir("/automacoes", null, { ...sem54, admin: true })).b, null);

/* Banco fora: a área fecha, o resto do sistema segue. */
const fora = { error: { message: "tempo" } };
assert.equal((await pedir("/automacoes", null, fora)).b.status, 503);
assert.equal((await pedir("/api/automacoes/robo", null, fora)).b.status, 503);
assert.equal((await pedir("/equipe", null, fora)).b, null);

console.log("acesso por área: ok");

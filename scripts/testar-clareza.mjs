/** SKU ganha nome, contas abrem, efeito de base pequena sai. */
import assert from "node:assert/strict";
import ts from "typescript";
import { readFileSync } from "node:fs";
const js = ts.transpileModule(readFileSync(new URL("../src/lib/apresentacoes/clareza.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const { nomear, clarear } = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
const nomes = new Map([["PA1", "Colchão Queen"]]);
assert.equal(nomear("PA1", nomes, 150), "PA1 · Colchão Queen");
assert.equal(nomear("PA1 · MLB9", nomes, 150), "PA1 · Colchão Queen · MLB9");
assert.equal(nomear("PA1 · curva A", nomes, 160), "PA1 · Colchão Queen · curva A");
assert.equal(nomear("PA1 · Já tem nome", nomes, 150), "PA1 · Já tem nome");
assert.equal(nomear("04/11", nomes, 150), "04/11");
assert.ok(nomear("PA1 · MLB9", new Map([["PA1", "x".repeat(300)]]), 150).length <= 150);
const m = { cenas: [
  { id: "canais", titulo: "c", fonte: "vendas_diarias", pontos: [{ rotulo: "Mercado Livre", valor: 3 }, { rotulo: "Amazon", valor: 1 }] },
  { id: "motion-accounts", titulo: "a", fonte: "f", pontos: [{ rotulo: "SP", valor: 1 }, { rotulo: "2ª", valor: 2 }] },
  { id: "motion-campaign-effect", titulo: "e", fonte: "f", pontos: [{ rotulo: "x", valor: 1716 }, { rotulo: "y", valor: -20 }] }] };
const s = clarear(m, nomes).cenas;
assert.deepEqual(s[0].pontos.map((p) => p.rotulo), ["Mercado Livre — 2ª", "Mercado Livre — SP", "Amazon"]);
assert.equal(s[0].pontos.reduce((t, p) => t + p.valor, 0), 4);
assert.deepEqual(s[2].pontos.map((p) => p.rotulo), ["y"]);
console.log("clareza: ok");

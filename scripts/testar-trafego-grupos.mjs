/** Conversão por conta, SKU e campanha sai da soma, e fecha com o total. */
import assert from "node:assert/strict";
import ts from "typescript";
import { readFileSync } from "node:fs";
const js = ts.transpileModule(readFileSync(new URL("../src/lib/trafego-grupos.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const G = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
const f = (mlb, sku, conta, campanha, cliques, vendas, investimento) => ({ mlb, sku, conta, campanha, impressoes: cliques * 100, cliques, investimento, receita: vendas * 100, vendas, vendasDiretas: vendas });
const fatos = [f("M1", "S1", "A", "X", 1000, 10, 500), f("M1", "S1", "A", "Y", 100, 10, 50), f("M2", "S2", "B", "X", 400, 0, 450), f("M3", "S2", "B", "X", 10, 0, 1)];
const total = G.resumirAds(fatos);
assert.equal(total.conversao, (20 * 100) / 1510, "conversão da soma, não média das taxas");
for (const chave of [G.chaveCampanha, G.chaveSku, (x) => x.conta]) {
  const partes = [...G.agruparAds(fatos, chave).values()].map(G.resumirAds);
  for (const k of ["cliques", "vendas", "investimento", "receita"]) assert.equal(partes.reduce((t, p) => t + p[k], 0), total[k], `${k} fecha`);
}
assert.equal(G.agruparAds(fatos, G.chaveCampanha).size, 3, "mesma campanha em contas diferentes não se mistura");
assert.equal(G.resumirAds([]).conversao, null, "sem clique não é zero");
assert.equal(G.resumirAds([fatos[2]]).custoPorVenda, null);
assert.equal(G.lerAds(G.resumirAds([fatos[3]]), total).rotulo, "poucos cliques");
assert.equal(G.lerAds(G.resumirAds([fatos[2]]), total).rotulo, "clica e não vende");
assert.equal(G.concentracao([80, 10, 10]), 1);
assert.equal(G.concentracao([50, 30, 20]), 2);
assert.equal(G.concentracao([]), 0);
assert.equal(G.conversaoDeVisita([{ visitas: 100, unidades: 2 }, { visitas: null, unidades: 50 }]), 2, "sem visita medida fica fora");
assert.equal(G.janelaAnterior("2026-11-03|2026-12-02", ["2026-10-04|2026-11-02"]), "2026-10-04|2026-11-02");
assert.equal(G.janelaAnterior("2026-11-03|2026-12-02", ["2026-10-05|2026-11-03"]), null);
console.log("OK — tráfego por conta, SKU e campanha");

/** A coluna Piso acompanha a tolerância e é o limite que o motor usa para decidir. */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "../node_modules/jiti/lib/jiti.mjs";
const raiz = fileURLToPath(new URL("../", import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(raiz, "src") }, interopDefault: true });
const { processItem, precoPiso, toleranciaEfetiva } = await jiti.import(path.join(raiz, "src/lib/planilhas/motor-promocoes.ts"));

for (const comoUsar of ["piso", "alvo"]) for (const toleranciaPct of [0, 2.5, 5, 10]) {
  const data = {
    baseMlb: new Map([["M", { tipo: "classico", padrao: 0.115 }]]),
    precosSKU: new Map([["S", { 0.115: 100, 0.075: 100 }]]), precosMLB: new Map(),
    regra: { modo: "tabela", margemMinima: 0, comoUsar, toleranciaPct },
  };
  const piso = precoPiso(100, toleranciaEfetiva(data));
  assert.equal(piso, 100 - toleranciaPct);
  for (const [preco, entra] of [[piso, true], [piso - 0.5, false]]) for (const tarifa of [null, preco * 0.05]) {
    const r = processItem("M", "S", tarifa, preco, 200, data);
    assert.equal(r.action === "Participar", entra, `${comoUsar} ${toleranciaPct}% ${preco} tarifa ${tarifa}: ${r.pendencia}`);
    assert.equal(r.tabelaCalculada, 100);
  }
}
console.log("ok");

/** Em campanha nossa o aviso e a sobra usam o preço que sai; na do canal, a proposta. */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";
import { createJiti } from "../node_modules/jiti/lib/jiti.mjs";
const raiz = fileURLToPath(new URL("../", import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(raiz, "src") }, interopDefault: true });
const { processarPlanilha } = await jiti.import(path.join(raiz, "src/lib/planilhas/processar.ts"));

const data = {
  baseMlb: new Map([["MLB1", { tipo: "classico", padrao: 0.115 }]]),
  precosSKU: new Map([["S", { 0.115: 2500 }]]), precosMLB: new Map(),
  regra: { modo: "tabela", margemMinima: 0, comoUsar: "alvo", toleranciaPct: 5 },
};
const rodar = async (nossa, extra = 0, proposta = 2000) => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Promoções");
  ws.addRow(["TITLE", "ITEM_ID", "SKU", nossa ? "PROMOTION_NAME" : "PROMO_NAME", nossa ? "DATE_VALIDITY" : "DATE",
    "ORIGINAL_PRICE", "DISCOUNT_PERCENTAGE", "FINAL_PRICE", "ACTION", ...(nossa ? [] : ["PROMO_TYPE"])]);
  ws.addRow(["Colchão", "MLB1", "S", "Teste", "De 2 a 5 de Dezembro", 4000, 50, proposta, "Participar", ...(nossa ? [] : ["DEAL"])]);
  ws.getCell("I2").dataValidation = { type: "list", formulae: ['"Participar,Não participar"'] };
  const r = await processarPlanilha(Buffer.from(await wb.xlsx.writeBuffer()), "t.xlsx", data, extra);
  return r.linhas[0];
};

const nossa = await rodar(true);
assert.deepEqual(nossa.tags, ["ajustado_tabela"]);
assert.ok(nossa.aprovado && nossa.precoOferta >= 2500);
// Proposta alta também é ajustada, e a sobra sai do nosso preço (2.520), não da proposta.
const alta = await rodar(true, 0, 3800);
assert.deepEqual(alta.tags, ["ajustado_tabela"]);
assert.equal(alta.folga, +(alta.precoOferta - 2500).toFixed(2));
assert.ok(alta.folga < 40);
// Já estava no melhor preço: nada a ajustar, nada a descontar.
assert.deepEqual((await rodar(true, 0, alta.precoOferta)).tags, []);
// Na do canal, proposta acima da tabela continua sendo sobra de verdade.
const sobra = await rodar(false, 0, 3000);
assert.deepEqual(sobra.tags, ["folga"]);
assert.equal(sobra.folga, 500);
const doCanal = await rodar(false);
assert.ok(doCanal.tags.includes("tabela_acima_ml") && !doCanal.aprovado);
// Desconto extra vai abaixo da tabela de propósito: o aviso continua.
assert.ok((await rodar(true, 0.1)).tags.includes("tabela_acima_ml"));
console.log("ok");

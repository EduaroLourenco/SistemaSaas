/** As chaves do Processar planilha. Uso: node scripts/testar-chaves-planilha.mjs */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";
import { createJiti } from "../node_modules/jiti/lib/jiti.mjs";

const raiz = fileURLToPath(new URL("../", import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(raiz, "src") } });
const M = await jiti.import(path.join(raiz, "src/lib/planilhas/motor-promocoes.ts"));
const { simularRegras } = await jiti.import(path.join(raiz, "src/lib/planilhas/simular-regras.ts"));

const faixas = {};
for (let k = 0; k <= 400; k++) faixas[k / 1000] = 100;
const base = (chaves, extra = {}) => ({
  baseMlb: new Map([["MLB1", { tipo: "Clássico", padrao: 0.115 }], ["MLB2", { tipo: "Clássico", padrao: 0.115 }]]),
  precosSKU: new Map([["X", faixas]]), precosMLB: new Map(),
  regra: { modo: "tabela", margemMinima: 0, comoUsar: "alvo", toleranciaPct: 5, ...extra, ...(chaves ? { chaves } : {}) },
});
const item = (preco, b, { taxa = null, nossa = false, cheio = 150 } = {}) => {
  const r = M.processItem("MLB1", "X", taxa, preco, cheio, b, "S", "N", 0, undefined, nossa);
  return [r.action, r.newPrice];
};

// Sem chaves, igual a antes; e o padrão é o mesmo que não mandar nada.
for (const b of [base(), base(M.CHAVES_PADRAO)]) {
  assert.deepEqual(item(97, b, { taxa: 3 }), ["S", null], "redução: aceita na tolerância, sem mexer no preço");
  assert.deepEqual(item(94, b, { taxa: 3 }), ["N", null]);
  assert.deepEqual(item(120, b, { taxa: 3 }), ["S", null]);
  assert.deepEqual(item(97, b), ["S", null]);
  assert.deepEqual(item(120, b), ["S", null]);
  assert.deepEqual(item(90, b, { nossa: true }), ["S", 100.5], "nossa: vai ao mínimo, não usa tolerância");
}
// Com redução: o motor diz o preço menor; quem deixa escrever é a planilha (abaixo).
assert.deepEqual(item(120, base({ semReducaoPreco: "minimo" }), { taxa: 3 }), ["S", null], "a escolha de um tipo não vaza");
assert.deepEqual(item(120, base({ reducaoPreco: "minimo" }), { taxa: 3 }), ["S", 100]);
assert.deepEqual(item(120, base({ reducaoPreco: "tolerancia" }), { taxa: 3 }), ["S", 95]);
assert.deepEqual(item(94, base({ reducaoPreco: "tolerancia" }), { taxa: 3 }), ["N", null]);
assert.deepEqual(item(120, base({ reducaoPreco: "tolerancia" }, { comoUsar: "piso" }), { taxa: 3 }), ["S", 95]);
assert.deepEqual(item(97, base({ reducaoTolerancia: false }), { taxa: 3 }), ["N", null]);
assert.equal(item(97, base({ reducaoTolerancia: false }))[0], "S", "a chave de um caso não vaza para o outro");
assert.equal(item(120, base({ reducao: false }), { taxa: 3 })[0], "N");
assert.equal(item(97, base({ semReducaoTolerancia: false }))[0], "N");
assert.equal(item(120, base({ semReducao: false }))[0], "N");
// Sem redução: até o mínimo, ou até o mínimo menos a tolerância.
for (const comoUsar of ["alvo", "piso"]) {
  assert.deepEqual(item(120, base({ semReducaoPreco: "minimo" }, { comoUsar })), ["S", 100]);
  assert.deepEqual(item(120, base({ semReducaoPreco: "tolerancia" }, { comoUsar })), ["S", 95]);
  assert.deepEqual(item(97, base({ semReducaoPreco: "minimo" }, { comoUsar })), ["S", null], "nunca sobe");
  assert.deepEqual(item(97, base({ semReducaoPreco: "minimo", semReducaoTolerancia: false }, { comoUsar })), ["N", null]);
  assert.deepEqual(item(97, base({ semReducaoPreco: "tolerancia", semReducaoTolerancia: false }, { comoUsar })), ["S", 95], "quem desce até a tolerância também a aceita");
}
// Nossa.
assert.equal(item(90, base({ nossaPreco: "tolerancia" }), { nossa: true })[1], 96);
assert.deepEqual(item(120, base({ nossaPreco: "canal" }), { nossa: true }), ["S", null]);
assert.deepEqual(item(97, base({ nossaPreco: "canal" }), { nossa: true }), ["N", null]);
assert.deepEqual(item(97, base({ nossaPreco: "canal", nossaTolerancia: true }), { nossa: true }), ["S", null]);
assert.equal(item(90, base({ nossa: false }), { nossa: true })[0], "N");
assert.deepEqual(item(100, base(), { nossa: true, cheio: 102 }), ["N", null], "mínimo não dá 5%");
assert.deepEqual(item(100, base({ nossaTolerancia: true }), { nossa: true, cheio: 102 }), ["S", 96.9], "a tolerância dá: entra nos 5%, sem gastar tudo");
// Aumento do mínimo: só com a regra ligada, em todos os tipos.
assert.deepEqual(item(104, base({ aumentoPct: 5, reducaoTolerancia: false, semReducaoTolerancia: false })), ["S", null]);
const cupom = { aumento: true, aumentoPct: 5, reducaoTolerancia: false, semReducaoTolerancia: false, semReducaoPreco: "minimo", reducaoPreco: "minimo" };
assert.equal(item(104, base(cupom))[0], "N");
assert.equal(item(104, base(cupom), { taxa: 3 })[0], "N");
assert.deepEqual(item(120, base(cupom)), ["S", 105]);
assert.deepEqual(item(120, base(cupom), { taxa: 3 }), ["S", 105]);
assert.deepEqual(item(90, base(cupom), { nossa: true }), ["S", 105]);
// Entrada suja fica no padrão.
assert.deepEqual(M.lerChaves({ reducao: "x", semReducao: false, outra: true, nossaPreco: "zero", aumentoPct: 900, semReducaoPreco: "minimo" }),
  { ...M.CHAVES_PADRAO, semReducao: false, aumentoPct: 50, semReducaoPreco: "minimo" });

// Simulação: uma planilha do canal, sem redução.
const livro = new ExcelJS.Workbook();
const aba = livro.addWorksheet("P");
aba.addRow(["ITEM_ID", "SKU", "ORIGINAL_PRICE", "FINAL_PRICE", "SALE_FEE", "ACTION", "PROMO_TYPE"]);
aba.addRow(["MLB1", "X", 150, 97, "", "", "DEAL"]);
aba.addRow(["MLB2", "X", 150, 120, "", "", "DEAL"]);
const s = await simularRegras([{ nome: "a.xlsx", buffer: Buffer.from(await livro.xlsx.writeBuffer()) }], base(), 0);
assert.deepEqual([s.lidos, s.participam, s.reescritos], [2, 2, 0]);
assert.equal(s.efeitos.semReducaoTolerancia.saem, 1);
assert.equal(s.efeitos.semReducao.saem, 2);
assert.equal(s.efeitos["semReducaoPreco:tolerancia"].precos, 2, "97 e 120 descem a 95");
assert.equal(s.efeitos["semReducaoPreco:minimo"].precos, 1);
assert.equal(s.efeitos["semReducaoPreco:canal"], undefined, "a opção atual não é mudança");
assert.equal(s.efeitos.nossaTolerancia.precos, 0);
assert.equal(s.efeitos.aumento.saem, 1, "97 sai: o mínimo com 5% e tolerância é 99,75");

// Com redução, o preço só é escrito onde a planilha deixa.
const { processarPlanilha } = await jiti.import(path.join(raiz, "src/lib/planilhas/processar.ts"));
const comReducao = async (marca, linhas) => {
  const l = new ExcelJS.Workbook();
  const a = l.addWorksheet("P");
  a.addRow(["ITEM_ID", "SKU", "ORIGINAL_PRICE", "FINAL_PRICE", "SALE_FEE", "ACTION", "PROMO_TYPE", "FLEX_EDIT_TYPE"]);
  a.addRow(["", "", "", marca]);
  for (const x of linhas) a.addRow(x);
  const r = await processarPlanilha(Buffer.from(await l.xlsx.writeBuffer()), "b.xlsx", base({ reducaoPreco: "minimo", semReducaoPreco: "minimo" }), 0, l);
  return r.linhas.map((x) => [x.aprovado, x.precoOferta]);
};
const red = (flex) => ["MLB1", "X", 150, 120, 3, "", "SMART_CAMPAIGN", flex];
assert.deepEqual(await comReducao("Você pode alterar esta coluna.", [red("PRICE"), red("")]), [[true, 100], [true, 120]]);
assert.deepEqual(await comReducao("Não altere esta coluna", [red("PRICE"), ["MLB1", "X", 150, 120, "", "", "DEAL", ""]]), [[true, 120], [true, 120]]);
console.log("ok");

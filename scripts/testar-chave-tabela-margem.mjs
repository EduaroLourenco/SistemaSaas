/**
 * A chave da tabela e a da margem são separadas: ligar uma não liga a outra.
 *
 *   node scripts/testar-chave-tabela-margem.mjs
 *
 * Até 04/12/2026 eram um campo só (`comoUsar`). Na aba Tabela a chave
 * aparecia como "Usar como preço mínimo", e ligá-la ligava também
 * "a tolerância pode furar a margem" — o Eduardo achou estranho, e era.
 * Agora a margem lê `furaMargem`, e só cai em `comoUsar` quando o campo
 * não vem (quem chama sem a chave nova decide como antes).
 */
import assert from "node:assert/strict";
import { createJiti } from "../node_modules/jiti/lib/jiti.mjs";
const { precoDaMargem, getPrecoTabela } = await createJiti(import.meta.url).import("../src/lib/planilhas/motor-promocoes.ts");

const CUSTO = { mercadoria: 60, embalagem: 5, frete: 20, impostoPct: 10, margemMinimaPct: 10 };
const FUNDO = Math.round(((85 * 100) / (100 - 11.5 - 10 - 10)) * 100) / 100; // preço que deixa exatamente 10% de margem
const ALVO = Math.round(((85 * 100) / (100 - 11.5 - 10 - 10) / 0.95) * 100) / 100; // fundo aberto pela tolerância de 5%
const dados = (modo, regra) => ({
  baseMlb: new Map(), precosMLB: new Map(),
  precosSKU: new Map([["SK1", { 0.115: 100 }]]),
  custos: new Map([["SK1", CUSTO]]),
  regra: { modo, margemMinima: 10, toleranciaPct: 5, ...regra },
});
const margem = (regra) => precoDaMargem(dados("margem", regra), "SK1", 0.115);

// a chave da tabela ligada não fura a margem; a da margem fura sozinha
assert.equal(margem({ comoUsar: "piso", furaMargem: false }), ALVO, "tabela como piso não pode furar a margem");
assert.equal(margem({ comoUsar: "alvo", furaMargem: true }), FUNDO, "a chave da margem fura mesmo com a tabela como alvo");
// sem o campo novo, como era
assert.equal(margem({ comoUsar: "piso" }), FUNDO);
assert.equal(margem({ comoUsar: "alvo" }), ALVO);
// "o maior dos dois": a margem segue a chave dela, não a da tabela
assert.equal(getPrecoTabela(dados("maior", { comoUsar: "piso", furaMargem: false }), "SK1", "MLB1", 0.115), Math.max(100, ALVO));
assert.equal(getPrecoTabela(dados("maior", { comoUsar: "alvo", furaMargem: true }), "SK1", "MLB1", 0.115), Math.max(100, FUNDO));

console.log(`chaves separadas: fundo ${FUNDO}, com folga ${ALVO} — 6 casos certos`);

/** Custo de envio do Meli: valores cobrados em pedidos reais (ago–dez/2026). */
import assert from "node:assert/strict";
import { createJiti } from "jiti";
const f = await createJiti(import.meta.url).import("../src/lib/precificacao/frete-meli.ts");
assert.equal(f.freteMeli(16.89, 0), 5.65);
assert.equal(f.freteMeli(27.99, f.linhaDoPeso(0.1)), 6.85);
assert.equal(f.freteMeli(43.53, 7), 8.85); // PAA2685, 4 a 5 kg
assert.equal(f.freteMeli(10, 0), 5); // teto: metade do preço
assert.equal(f.freteMeli(78.99, 0), 8.15);
assert.equal(f.freteMeli(79, 0), 12.95);
assert.equal(f.freteMeli(77.93, 3, "amarela"), 9.89); // 549926, reputação amarela em 21/11
assert.equal(f.freteMeli(250, 17, "amarela"), 110.34);
assert.equal(f.freteMeli(10, 0, "vermelha"), 5);
assert.equal(f.reputacaoDoNivel("4_light_green"), "verde");
assert.equal(f.reputacaoDoNivel("3_yellow"), "amarela");
assert.equal(f.linhaDosPedidos([{ preco: 43.53, frete: 8.85 }, { preco: 38.07, frete: 8.85 }]), 7);
assert.equal(f.linhaDosPedidos([{ preco: 10, frete: 5 }]), null); // teto não revela o peso
assert.equal(f.linhaDosPedidos([{ preco: 16.05, frete: 99 }]), null);
assert.equal(f.rotuloDaLinha(7), "4 a 5 kg");
console.log("ok: custo de envio confere com os pedidos");

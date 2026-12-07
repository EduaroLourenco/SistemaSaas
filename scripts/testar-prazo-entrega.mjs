/** Conta a prazo sem manuseio do Meli: o prazo é a entrega prometida, nunca uma data de despacho inventada. */
import assert from "node:assert/strict";
import path from "node:path";
import { createJiti } from "../node_modules/jiti/lib/jiti.mjs";

const raiz = process.cwd();
const jiti = createJiti(import.meta.url, {
  alias: { "@": path.join(raiz, "src"), "server-only": path.join(raiz, "node_modules/server-only/empty.js") },
});
const E = await jiti.import(path.join(raiz, "src/lib/dados/envios-meli.ts"));

const compra = "2026-11-26T12:37:29.000-04:00";
const ordem = { id: 1, date_created: compra, order_items: [{ quantity: 1, manufacturing_days: null }] };

// Venda 2000019794976116 em 07/12/2026: manuseio zerado, o Meli só promete chegar em 28/12.
assert.deepEqual(E.limiteProprio(compra, null, ordem, "2026-12-28"), { limite: "2026-12-28T23:59:59-03:00", origem: "entrega" });
// Antes da Intelipost: manuseio informado manda.
assert.deepEqual(E.limiteProprio(compra, 240, ordem, "2026-12-28"), { limite: "2026-12-06T13:37:29-03:00", origem: "prazo" });
assert.equal(E.limiteProprio(compra, null, { ...ordem, order_items: [{ manufacturing_days: 10 }] }, null).origem, "prazo");
// Mercado Envios sem sla: sem prazo, não vira entrega.
assert.equal(E.limiteProprio(compra, null, ordem, null), null);

// Retrato gravado com os 10 dias inventados.
const velho = { conta: "a prazo", pedido: 1, compra, limite: "2026-12-06T13:37:29-03:00", origem: "estimado", dias: -1, entrega: "2026-12-28", situacao: "", comprador: null, itens: [], total: 0 };
assert.deepEqual([E.semEstimado(velho).limite, E.semEstimado(velho).origem], ["2026-12-28T23:59:59-03:00", "entrega"]);
const saiu = { ...velho, meli: { status: "despachado", despachadoEm: "2026-12-07T10:08:45-04:00", entregueEm: null, atrasou: true } };
assert.equal(E.semEstimado(saiu).meli.atrasou, null);
const doCanal = { ...velho, origem: "canal" };
assert.equal(E.semEstimado(doCanal), doCanal);

console.log("ok: prazo pela entrega prometida");

/**
 * Etapa e atraso de entrega da tela Pedidos.
 *
 * Roda: node scripts/testar-etapas-pedidos.mjs
 */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "../node_modules/jiti/lib/jiti.mjs";

const raiz = fileURLToPath(new URL("../", import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(raiz, "src") } });
const { etapaDe, entregaAtrasada, desempenhoMe1 } = await jiti.import(path.join(raiz, "src/lib/envios/etapas.ts"));

const meli = (status, entregueEm = null) => ({ saiu: true, meli: { status, despachadoEm: null, entregueEm }, entrega: "2026-12-01" });

assert.equal(etapaDe({ saiu: false }), "pendentes");
assert.equal(etapaDe({ saiu: false }, "despachado"), "enviados", "a logística marcou antes do Meli");
assert.equal(etapaDe({ saiu: false }, "entregue"), "entregues");
assert.equal(etapaDe({ saiu: true }), "enviados", "coletado sem baixa no Meli");
assert.equal(etapaDe(meli("despachado")), "caminho");
assert.equal(etapaDe(meli("despachado"), "entregue"), "entregues", "envio próprio sem baixa no Meli");
assert.equal(etapaDe(meli("entregue")), "entregues");
assert.equal(etapaDe(meli("nao_entregue"), "entregue"), "voltou", "o Meli manda");

assert.equal(entregaAtrasada(meli("despachado"), "2026-12-01"), false, "o dia da previsão ainda vale");
assert.equal(entregaAtrasada(meli("despachado"), "2026-12-02"), true);
/* 02:30 UTC do dia 2 ainda é dia 1 em Brasília. */
assert.equal(entregaAtrasada(meli("entregue", "2026-12-02T02:30:00Z"), "2026-12-09"), false);
assert.equal(entregaAtrasada(meli("entregue", "2026-12-02T12:00:00Z"), "2026-12-09"), true);
assert.equal(entregaAtrasada(meli("entregue"), "2026-12-09"), null, "sem data de entrega não dá para dizer");
assert.equal(entregaAtrasada({ ...meli("despachado"), entrega: null }, "2026-12-09"), null);


// Painel do Meli em 03/12/2026 (conta a prazo): 2 de 5 envios corretos.
const me1 = (entrega, status, entregueEm = null) => ({ ...meli(status, entregueEm), entrega, logistica: "me1" });
const semana = [
  me1("2026-11-30", "despachado"), me1("2026-11-30", "entregue", "2026-11-19T12:00:00.000-04:00"),
  me1("2026-12-01", "entregue", "2026-11-24T12:00:00.000-04:00"),
  me1("2026-12-02", "despachado"), me1("2026-12-02", "despachado"),
  me1("2026-12-03", "entregue", "2026-12-02T12:00:00.000-04:00"),
  me1("2026-11-27", "despachado"), { ...me1("2026-12-01", "despachado"), logistica: "me2" },
  { ...me1("2026-12-01", "despachado"), cancelada: true },
];
assert.deepEqual(desempenhoMe1(semana, "2026-12-03"), { inicio: "2026-11-30", fim: "2026-12-06", vencidos: 5, incorretos: 3, aVencer: 1 });
console.log("ok");

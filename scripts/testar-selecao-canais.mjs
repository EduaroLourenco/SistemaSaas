/** Dois canais juntos = a soma dos dois em separado. */
import assert from "node:assert/strict";
import ts from "typescript";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";

const pasta = mkdtempSync(join(tmpdir(), "gerizo-selecao-"));
try {
  const ler = (f) => ts.transpileModule(readFileSync(new URL(`../src/${f}.ts`, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  writeFileSync(join(pasta, "mock.js"), "exports.CANAL_NOMES={};exports.CANAL_CORES={};");
  writeFileSync(join(pasta, "anual.js"), ler("mock/anual").replace('"@/mock"', '"./mock.js"'));
  writeFileSync(join(pasta, "selecao.js"), ler("lib/selecao-canais").replace('"@/mock/anual"', '"./anual.js"'));
  writeFileSync(join(pasta, "recorte.js"), ler("lib/recorte"));
  const req = createRequire(import.meta.url);
  const { ANUAL_SERIES, ANO_ANTERIOR, CANAIS_ANUAL, somar, derivar } = req(join(pasta, "anual.js"));
  const S = req(join(pasta, "selecao.js"));
  const R = req(join(pasta, "recorte.js"));
  const perto = (a, b, m) => assert.ok(Math.abs(a - b) < 0.2, `${m}: ${a} ≠ ${b}`);

  const ml = somar(ANUAL_SERIES.ml), sh = somar(ANUAL_SERIES.shopee);
  const dois = somar(S.somarSeriesAnuais(["ml", "shopee"], CANAIS_ANUAL, ANUAL_SERIES));
  for (const k of ["receita", "pedidos", "visitas", "ads", "meta", "valorCancelado", "pedidosCancelados"]) perto(dois[k], ml[k] + sh[k], k);
  perto(derivar(dois).ticket, (ml.receita + sh.receita) / (ml.pedidos + sh.pedidos), "ticket sobre a soma");
  assert.ok(Math.abs(derivar(dois).ticket - (derivar(ml).ticket + derivar(sh).ticket) / 2) > 1, "ticket não é média");
  perto(S.somarAnterior(["ml", "shopee"], CANAIS_ANUAL, ANO_ANTERIOR).receita, ANO_ANTERIOR.ml.receita + ANO_ANTERIOR.shopee.receita, "ano anterior");
  assert.equal(S.somarSeriesAnuais([], CANAIS_ANUAL, ANUAL_SERIES), ANUAL_SERIES.todos);
  assert.equal(S.somarSeriesAnuais(["ml"], CANAIS_ANUAL, ANUAL_SERIES), ANUAL_SERIES.ml);
  assert.deepEqual(S.itensDaSelecao(CANAIS_ANUAL.map((c) => c.id), CANAIS_ANUAL), ["todos"]);

  // Canal com duas contas: a conta não entra duas vezes, e as duas juntas são o canal (onde está a meta).
  const canais = [{ id: "g", nome: "Meli", agrupa: ["a", "b"] }, { id: "a", nome: "A" }, { id: "b", nome: "B" }, { id: "x", nome: "X" }];
  assert.deepEqual(S.itensDaSelecao(["g", "a"], canais), ["g"]);
  assert.deepEqual(S.itensDaSelecao(["a", "b"], canais), ["g"]);
  assert.deepEqual(S.itensDaSelecao(["a", "x"], canais), ["a", "x"]);
  assert.deepEqual(S.itensDaSelecao(["g", "x"], canais), ["todos"]);
  const mes = (receita, meta) => [{ mes: 0, rotulo: "Jan", rotuloLongo: "Janeiro", receita, pedidos: 1, visitas: 0, ads: 0, pedidosCancelados: 0, valorCancelado: 0, meta, receitaMeta: receita }];
  const series = { todos: mes(0, 0), g: mes(300, 400), a: mes(100, 0), b: mes(200, 0), x: mes(50, 100), };
  assert.equal(derivar(S.somarSeriesAnuais(["a", "x"], canais, series)[0]).pctMeta, 50, "conta sem meta própria não infla o atingimento");

  // Recorte na URL.
  assert.deepEqual(R.lerRecorte("c1"), { canalId: "c1" });
  assert.deepEqual(R.lerRecorte("conta:k1"), { contaCanalId: "k1" });
  assert.deepEqual(R.lerRecorte(""), {});
  const r = R.lerRecorte("c1,conta:k3");
  assert.equal(R.valorRecorte(r), "c1,conta:k3");
  const linhas = [["c1", "k1"], ["c1", "k2"], ["c2", "k3"], ["c2", "k4"]].map(([canalId, contaCanalId]) => ({ canalId, contaCanalId }));
  assert.equal(linhas.filter((l) => R.noRecorte(r, l)).length, 3);
  assert.equal(linhas.filter((l) => R.noRecorte(R.lerRecorte("c1,conta:k1"), l)).length, 2, "canal + conta dele não conta em dobro");
  const contas = linhas.map((l) => ({ contaId: l.contaCanalId, contaNome: l.contaCanalId, canalId: l.canalId, canalNome: l.canalId }));
  assert.deepEqual([...R.canaisInteiros(r, contas)], ["c1"]);
  assert.deepEqual([...R.canaisInteiros(R.lerRecorte("conta:k3,conta:k4"), contas)], ["c2"]);
  assert.equal(R.canaisInteiros({}, contas), null);
  assert.equal(R.canaisInteiros(R.lerRecorte("conta:k3"), contas).size, 0, "uma conta de canal com duas: despesa do canal fica fora");
  console.log("OK — seleção de vários canais");
} finally {
  rmSync(pasta, { recursive: true, force: true });
}

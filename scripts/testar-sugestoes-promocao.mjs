/**
 * O motor das Promoções sugeridas, com os anúncios reais da Bom de
 * Compras lidos em 25/11/2026. Não chama banco nem canal.
 *
 * Uso: node scripts/gerar-lib.mjs && node scripts/testar-sugestoes-promocao.mjs
 */
import { strict as assert } from "node:assert";
import { casaBusca, desempenhoPorPreco, sugerir, sugerirTodos, giroDoItem, comTabela, faltaNaLinha, minimosDaLinha, cobertura, estadoDaRegra, virarRegra, virarAlvo, REGRAS_DO_ROBO, PARAMETROS_PADRAO as P } from "./lib/sugestoes-promocao.mjs";

import { corpoDaAlteracao } from "./lib/corpo-promocao.mjs";
import { conferirPedido, jaEntrou } from "./lib/conferir-pedido.mjs";

const HOJE = new Date("2026-11-26T12:00:00-03:00");
const promo = (o) => ({
  codigo: "X", tipo: "SMART", nome: null, status: "candidate", preco: null, precoCheio: null, minimo: null, maximo: null,
  sugerido: null, meliPct: null, sellerPct: null, oferta: null, inicio: null, fim: null, prazo: null,
  estoqueMin: null, estoqueMax: null, boost: null, ...o,
});
const item = (o) => ({
  contaId: "bdc", contaNome: "Meli", mlb: "MLB1", sku: "SKU", titulo: "t", foto: null, tipoAnuncio: "classico",
  statusAnuncio: "active", estoque: 100, precoCheio: null, minimo: null, custo: null, comissaoPct: null,
  vendas: { u7: 20, u30: 100, u90: 300, ultimaVenda: "2026-11-25T10:00:00-03:00" }, catalogo: null, promos: [], ...o,
});
const black = (o) => promo({ codigo: "C-MLB6565848", tipo: "SELLER_CAMPAIGN", nome: "Oferta Black Interna", ...o });

/* ── GP730 Clássico: a co-participada ganha de baixar sozinho ── */
{
  const s = sugerir(item({
    mlb: "MLB4679320929", sku: "GP730", estoque: 522, precoCheio: 148.9,
    minimo: { valor: 99.9, fonte: "tabela", vigencia: "2026-11-26" },
    promos: [
      promo({ codigo: "P-MLB18251004", nome: "Massivo FH Houseware Nov", preco: 97.49, precoCheio: 148.9, meliPct: 4, sellerPct: 30.5, oferta: "CANDIDATE-MLB4679320929-77851483561" }),
      black({ status: "started", preco: 101.25, precoCheio: 148.9 }),
    ],
  }), P, {}, HOJE);
  assert.equal(s.vitrine, 101.25);
  assert.equal(s.grupo, "aceitar");
  assert.equal(s.recomendada.regra, "meli_paga");
  assert.equal(s.recomendada.comprador, 97.49);
  assert.equal(s.recomendada.recebe, 103.49, "148,90 × (1 − 30,5%)");
  assert.deepEqual(s.recomendada.pedido, { mlb: "MLB4679320929", promocao: "P-MLB18251004", tipo: "SMART", oferta: "CANDIDATE-MLB4679320929-77851483561", estoque: null, tetoDoCanal: 97.49 });
  assert.ok(s.tags.some((t) => t.texto.startsWith("Meli paga")));
  /* Baixar a Black de 101,25 para 99,90 é 1,3%: abaixo da diferença mínima, não vira opção. */
  assert.ok(!s.opcoes.some((o) => o.acao === "baixar"));
}

/* ── GP524 Clássico: baixar a Black (PUT), a co-participada fica acima ── */
{
  const s = sugerir(item({
    mlb: "MLB5188476420", sku: "GP524", estoque: 12, precoCheio: 439.15,
    minimo: { valor: 361.68, fonte: "tabela", vigencia: null },
    promos: [
      promo({ codigo: "P-MLB18161016", preco: 395.23, precoCheio: 439.15, meliPct: 0.8, sellerPct: 9.2, oferta: "C1" }),
      black({ status: "started", preco: 412.8, precoCheio: 439.15 }),
    ],
  }), P, {}, HOJE);
  assert.equal(s.grupo, "baixar");
  assert.deepEqual(s.recomendada.pedido, { mlb: "MLB5188476420", promocao: "C-MLB6565848", tipo: "SELLER_CAMPAIGN", preco: 361.68, alterar: true, precoAtual: 412.8 });
}

/* ── GP524 Premium: a Black aceita até 430,25 e o mínimo é 440,58 ── */
{
  const s = sugerir(item({
    tipoAnuncio: "premium", vendas: null, precoCheio: 452.9, minimo: { valor: 440.58, fonte: "tabela", vigencia: null },
    promos: [black({ preco: 0, precoCheio: 452.9, minimo: 90.58, maximo: 430.25 })],
  }), P, {}, HOJE);
  assert.equal(s.grupo, "fora");
  assert.match(s.motivo, /aceita até 430,25/);
}

/* ── GP243 Clássico: convite da Black, entra no mínimo ── */
{
  const s = sugerir(item({
    precoCheio: 22.9, minimo: { valor: 14.9, fonte: "tabela", vigencia: null },
    promos: [black({ preco: 0, precoCheio: 22.9, minimo: 4.58, maximo: 21.75, prazo: "2026-11-30T23:59:00-03:00" })],
  }), P, {}, HOJE);
  assert.equal(s.grupo, "aceitar");
  assert.equal(s.recomendada.acao, "entrar");
  assert.deepEqual(s.recomendada.pedido, { mlb: "MLB1", promocao: "C-MLB6565848", tipo: "SELLER_CAMPAIGN", preco: 14.9, oferta: null, estoque: null, tetoDoCanal: 21.75 });
}

/* ── GPCLASSICO: já vende abaixo do mínimo — alerta, nenhuma ação ── */
{
  const s = sugerir(item({
    precoCheio: 47.5, minimo: { valor: 59.9, fonte: "tabela", vigencia: null },
    promos: [black({ status: "started", preco: 45.12, precoCheio: 47.5 })],
  }), P, {}, HOJE);
  assert.equal(s.grupo, "alerta");
  assert.equal(s.opcoes.length, 0);
  assert.match(s.alertas[0], /45,12.*59,90/);
}

/* ── Diferença de centavos não vira sugestão ── */
{
  const s = sugerir(item({
    precoCheio: 45.9, minimo: { valor: 31.58, fonte: "tabela", vigencia: null },
    promos: [black({ status: "started", preco: 31.67 })],
  }), P, {}, HOJE);
  assert.equal(s.grupo, "no_alvo");
}

/* ── Sem mínimo: alerta, nunca aceita por padrão ── */
{
  const s = sugerir(item({ precoCheio: 100, promos: [promo({ preco: 80, precoCheio: 100, sellerPct: 15, oferta: "C" })] }), P, {}, HOJE);
  assert.equal(s.grupo, "alerta");
  assert.match(s.motivo, /sem preço mínimo/);
}

/* ── Estoque: quanto dura, há quanto não vende ── */
{
  const g = giroDoItem(item({ estoque: 300, vendas: { u7: 0, u30: 30, u90: 60, ultimaVenda: "2026-11-25T10:00:00-03:00" } }), P, HOJE);
  assert.equal(g.vendaDia, 1);
  assert.equal(g.coberturaDias, 300);
  assert.equal(g.sobrando, true);
  assert.equal(g.acabando, false);
}
{
  const g = giroDoItem(item({ estoque: 50, vendas: { u7: 0, u30: 0, u90: 0, ultimaVenda: null } }), P, HOJE);
  assert.equal(g.parado, true, "nunca vendeu em 90 dias e tem estoque");
  assert.equal(g.coberturaDias, null);
}
{
  const g = giroDoItem(item({ estoque: 40000 }), P, HOJE);
  assert.equal(g.semControle, true);
  assert.equal(g.coberturaDias, null, "40.000 é marcador, não saldo");
}
/* Parado libera tolerância extra: uma co-participada 4% abaixo do mínimo passa. */
{
  const base = {
    precoCheio: 100, minimo: { valor: 80, fonte: "tabela", vigencia: null },
    promos: [promo({ preco: 74, precoCheio: 100, sellerPct: 23, meliPct: 3, oferta: "C" })],
  };
  const girando = sugerir(item(base), P, {}, HOJE);
  assert.equal(girando.grupo, "fora", "recebe 77 < 80");
  const parado = sugerir(item({ ...base, vendas: { u7: 0, u30: 0, u90: 2, ultimaVenda: "2026-10-01T10:00:00-03:00" } }), P, {}, HOJE);
  assert.equal(parado.grupo, "aceitar", "parado: mínimo efetivo 76");
  assert.equal(parado.toleranciaUsada, 5);
  assert.equal(parado.marcada, false, "abaixo da tabela só por giro: começa desmarcada");
  assert.ok(parado.tags.some((t) => t.texto.startsWith("Abaixo da tabela")));
}
/* Estoque acabando: a sugestão vem desmarcada, e relâmpago não entra. */
{
  const s = sugerir(item({
    estoque: 5, vendas: { u7: 3, u30: 30, u90: 90, ultimaVenda: "2026-11-25T10:00:00-03:00" },
    precoCheio: 129.9, minimo: { valor: 100, fonte: "tabela", vigencia: null },
    promos: [
      promo({ codigo: "P-MLB18055120", tipo: "SMART_LIGHTNING", preco: 102.66, precoCheio: 129.9, sellerPct: 19.4, oferta: "R", estoqueMin: 5, estoqueMax: 33 }),
      promo({ codigo: "P-MLB18161016", preco: 108.16, precoCheio: 129.9, sellerPct: 15.5, oferta: "S" }),
    ],
  }), P, {}, HOJE);
  assert.equal(s.giro.acabando, true);
  assert.equal(s.marcada, false);
  assert.ok(!s.opcoes.some((o) => o.tipo === "SMART_LIGHTNING"));
}
/* Relâmpago: 30% do estoque, dentro da faixa do Meli. */
{
  const s = sugerir(item({
    estoque: 632, precoCheio: 19.45, minimo: { valor: 14, fonte: "tabela", vigencia: null },
    promos: [promo({ codigo: "P-MLB18055120", tipo: "SMART_LIGHTNING", preco: 15.29, precoCheio: 19.45, sellerPct: 12, meliPct: 9.4, oferta: "R", estoqueMin: 5, estoqueMax: 633 })],
  }), P, {}, HOJE);
  assert.equal(s.recomendada.unidades, 189);
  assert.equal(s.recomendada.pedido.estoque, 189);
}

/* ── O lápis: tolerância e mínimo por item ── */
{
  const base = item({ precoCheio: 100, minimo: { valor: 80, fonte: "tabela", vigencia: null }, promos: [promo({ preco: 75, precoCheio: 100, sellerPct: 22, oferta: "C" })] });
  assert.equal(sugerir(base, P, {}, HOJE).grupo, "fora");
  assert.equal(sugerir(base, P, { toleranciaPct: 3 }, HOJE).grupo, "aceitar", "77,60 ≤ 78");
  assert.equal(sugerir(base, P, { minimo: 70 }, HOJE).grupo, "aceitar");
}

/* ── Margem: nunca recebe abaixo do que fecha a margem ── */
{
  const custo = { mercadoria: 50, embalagem: 2, frete: 0, impostoPct: 10 };
  const base = item({ custo, comissaoPct: 12, precoCheio: 100, minimo: { valor: 70, fonte: "tabela", vigencia: null }, promos: [promo({ preco: 72, precoCheio: 100, sellerPct: 28, oferta: "C" })] });
  assert.equal(sugerir(base, P, {}, HOJE).grupo, "aceitar");
  const comMargem = sugerir(base, { ...P, margemMinimaPct: 10 }, {}, HOJE);
  assert.equal(comMargem.grupo, "fora", "52 / (1 − 0,32) = 76,47 > 72");
}

/* ── Pré-acordo e lista de fora ── */
{
  const base = item({ sku: "PA1", precoCheio: 100, minimo: { valor: 80, fonte: "tabela", vigencia: null }, promos: [promo({ tipo: "PRE_NEGOTIATED", preco: 85, precoCheio: 100, sellerPct: 10, oferta: "C" })] });
  assert.equal(sugerir(base, P, {}, HOJE).grupo, "fora");
  assert.equal(sugerir(base, { ...P, regrasDesligadas: ["pre_acordo"] }, {}, HOJE).grupo, "aceitar");
  assert.equal(sugerir(base, { ...P, regrasDesligadas: ["pre_acordo"], listaFora: ["pa1"] }, {}, HOJE).motivo, "na lista de fora");
}

/* ── Regra sem dado desliga sozinha ── */
{
  const itens = [item({}), item({ mlb: "MLB2" })];
  const cob = cobertura(itens);
  assert.deepEqual(cob.custo, { tem: 0, total: 2 });
  const margem = REGRAS_DO_ROBO.find((r) => r.codigo === "margem");
  assert.deepEqual(estadoDaRegra(margem, P, cob), { ligada: false, motivo: "0 de 2 com custo" });
}

/* ── A ordem da lista: aceitar antes de baixar, alertas depois ── */
{
  const lista = sugerirTodos([
    item({ mlb: "A", precoCheio: 47.5, minimo: { valor: 59.9, fonte: "tabela", vigencia: null }, promos: [black({ status: "started", preco: 45.12 })] }),
    item({ mlb: "B", precoCheio: 439.15, minimo: { valor: 361.68, fonte: "tabela", vigencia: null }, promos: [black({ status: "started", preco: 412.8 })] }),
    item({ mlb: "C", precoCheio: 22.9, minimo: { valor: 14.9, fonte: "tabela", vigencia: null }, promos: [black({ preco: 0, maximo: 21.75 })] }),
  ], P, new Map(), HOJE);
  assert.deepEqual(lista.map((s) => s.item.mlb), ["C", "B", "A"]);
}

/* ── Desempenho por preço: por dia no ar, não no total ── */
{
  const d = (data, preco, unidades, estoque = 10) => ({ data, preco, unidades, visitas: 100, estoque });
  const dias = [
    ...Array.from({ length: 20 }, (_, k) => d("a" + k, 120, 1)),      // 20 dias a 120: 1/dia
    ...Array.from({ length: 5 }, (_, k) => d("b" + k, 101.5 + k * 0.1, 3)), // 5 dias perto de 101: 3/dia
    d("c", 90, 9),                                                     // 1 dia a 90: sorte
    d("z", 80, 0, 0),                                                  // sem estoque: fora
    d("n", null, 4),                                                   // sem preço lido: fora
  ];
  const r = desempenhoPorPreco(dias);
  assert.equal(r.faixas.length, 3);
  assert.equal(r.melhor.de, 101.5, "a faixa de 1 dia não ganha");
  assert.equal(r.melhor.porDia, 3);
  assert.equal(r.faixas.find((f) => f.de === 120).unidades, 20);
}

/* ── Fora da tabela, não atrativa e campanha agendada ── */
{
  const base = { precoCheio: 200, minimo: { valor: 100, fonte: "tabela", vigencia: null } };
  const fixa = (o) => promo({ preco: 80, precoCheio: 200, sellerPct: 60, oferta: "C", ...o });
  const f = sugerir(item({ ...base, promos: [fixa(), black({ status: "candidate", preco: 70, precoCheio: 200, maximo: 90 })] }), P, {}, HOJE);
  assert.equal(f.recomendada, null, "fora da tabela nunca é recomendada");
  assert.equal(f.marcada, false);
  assert.deepEqual(f.foraDaTabela.map((o) => o.recebe), [80, 90], "fixa a 80; a de preço nosso só chega ao teto de 90");
  /* Convite que o canal sugere abaixo do mínimo, mas deixa subir: vai ao mínimo. */
  const sobe = sugerir(item({ ...base, promos: [black({ status: "candidate", preco: 70, precoCheio: 200, maximo: 190 })] }), P, {}, HOJE);
  assert.deepEqual(sobe.noMinimo.map((o) => [o.acao, o.recebe]), [["entrar", 100]]);
  assert.equal(sobe.foraDaTabela.length, 0);
  /* Preço do canal que não fica menor que o de hoje. */
  const n = sugerir(item({ ...base, promos: [black({ status: "started", preco: 110, precoCheio: 200 }), fixa({ preco: 120, sellerPct: 35 })] }), P, {}, HOJE);
  assert.deepEqual(n.naoAtrativas.map((o) => o.comprador), [120]);
  /* Agendada abaixo do mínimo sobe, e começa desmarcada; acima do teto de 5% de desconto, não. */
  const ag = sugerir(item({ ...base, promos: [black({ status: "pending", preco: 95, precoCheio: 200 })] }), P, {}, HOJE);
  assert.equal(ag.noMinimo[0].pedido.preco, 100);
  assert.equal(ag.marcada, false);
  assert.equal("corpo" in corpoDaAlteracao(ag.noMinimo[0].pedido), true);
  assert.equal("erro" in corpoDaAlteracao({ ...ag.noMinimo[0].pedido, agendada: false }), true);
  const vivo = (status, price) => [{ id: "C-MLB6565848", type: "SELLER_CAMPAIGN", status, price }];
  assert.equal(conferirPedido(ag.noMinimo[0].pedido, vivo("pending", 95)).vai, true);
  assert.equal(conferirPedido(ag.noMinimo[0].pedido, vivo("started", 95)).vai, false);
  assert.equal(jaEntrou(ag.noMinimo[0].pedido, vivo("pending", 95)), false, "95 não é 100: a subida não aconteceu");
  const curto = sugerir(item({ ...base, precoCheio: 104, promos: [black({ status: "pending", preco: 95, precoCheio: 104 })] }), P, {}, HOJE);
  assert.equal(curto.noMinimo.length, 0, "teto 98,80 < mínimo 100");
  /* Já abaixo do mínimo: continua alerta, mas a agendada pode ser corrigida. */
  const al = sugerir(item({ ...base, promos: [black({ status: "started", preco: 60 }), black({ codigo: "D", status: "pending", preco: 70 })] }), P, {}, HOJE);
  assert.deepEqual([al.grupo, al.opcoes.length, al.noMinimo.length], ["alerta", 0, 1]);
  /* A que respeita a tabela vem antes da mais barata que só a tolerância deixou passar. */
  const t = sugerir(item({ ...base, promos: [fixa({ codigo: "A", preco: 97, sellerPct: 51.5 }), fixa({ codigo: "B", preco: 105, sellerPct: 47.5 })] }), { ...P, toleranciaPct: 5 }, {}, HOJE);
  assert.equal(t.recomendada.promocao, "B");
  assert.deepEqual(t.foraDaTabela.map((o) => o.promocao), ["A"]);
}

/* ── A base do mínimo: tabela, margem ou as duas ── */
{
  /* (50 + 1 + 9) ÷ (1 − 11,5% − 6% − 10%) = 82,76 */
  const custo = { mercadoria: 50, embalagem: 1, frete: 9, impostoPct: 6 };
  const i = item({ precoCheio: 150, comissaoPct: 11.5, custo, margemMinimaPct: 10, minimo: { valor: 80, fonte: "tabela", vigencia: null }, promos: [black({ precoCheio: 150, maximo: 140 })] });
  const com = (baseMinimo, o = {}, a = {}, x = {}) => sugerir({ ...i, ...x }, { ...P, toleranciaPct: 5, baseMinimo, ...o }, a, HOJE);
  assert.deepEqual([com("preco").minimo, com("preco").minimoEfetivo, com("preco").fonteMinimo], [80, 76, "tabela"]);
  assert.deepEqual([com("margem").minimo, com("margem").minimoEfetivo, com("margem").fonteMinimo], [82.76, 82.76, "custo"], "tolerância não fura a margem");
  assert.equal(com("margem").recomendada.recebe, 82.76);
  assert.deepEqual([com("duas").minimo, com("duas").minimoEfetivo], [82.76, 82.76], "vale o maior");
  const alta = { minimo: { valor: 100, fonte: "tabela", vigencia: null } };
  assert.deepEqual([com("duas", {}, {}, alta).minimo, com("duas", {}, {}, alta).minimoEfetivo], [100, 95]);
  /* Uma cobre o que falta na outra. */
  assert.equal(com("duas", {}, {}, { minimo: null }).minimo, 82.76);
  assert.equal(com("duas", {}, {}, { custo: null }).minimo, 80);
  assert.equal(com("margem", {}, {}, { custo: null }).grupo, "alerta");
  assert.equal(com("preco", {}, {}, { minimo: null }).grupo, "alerta");
  assert.equal(com("margem", { margemMinimaPct: 30 }, {}, { margemMinimaPct: null }).minimo, 114.29, "sem margem própria, a padrão");
  assert.equal(com("margem", { margemParadoPct: 0 }, {}, { vendas: { u7: 0, u30: 0, u90: 0, ultimaVenda: null } }).minimoEfetivo, 72.73);
  assert.deepEqual([com("margem", {}, { minimo: 70 }).minimoEfetivo, com("margem", {}, { minimo: 70 }).fonteMinimo], [70, "ajustado"], "o lápis manda");
  assert.equal(com("preco", { regrasDesligadas: ["tolerancia"] }).minimoEfetivo, 80);

  const l = {
    sku: "SKU", produtoId: "p", titulo: "t", foto: null, tipos: { classico: { anuncios: 1, preco: 150, comissao: 11.5, comissao30: 6 } },
    classico: 80, premium: null, mercadoria: 50, embalagem: 1, impostoPct: 6, freteCadastro: 20, frete30: 9,
    margemMinimaPct: 10, unidades30: 3, margem30: null, adsPct: null,
  };
  assert.deepEqual(minimosDaLinha(l, { ...P, baseMinimo: "duas" }).classico, { tabela: 80, margem: 82.76, vale: 82.76 });
  const it = comTabela({ ...i, custo: null, comissaoPct: 11.5 }, l, null);
  assert.deepEqual([it.custo.frete, it.comissaoPct], [9, 11.5], "frete medido; comissão reduzida de campanha não baixa o piso");
  assert.equal(comTabela({ ...i, comissaoPct: null }, l, null).comissaoPct, 11.5, "sem comissão lida, a padrão do tipo");
  assert.ok(faltaNaLinha({ ...l, frete30: null, freteCadastro: 0 }, P).includes("custo"), "frete zero é por preencher");
  assert.deepEqual(faltaNaLinha(l, P), []);
  assert.deepEqual(faltaNaLinha({ ...l, classico: null, mercadoria: 0, margemMinimaPct: null }, P), ["preco", "custo", "margem", "tudo"]);
}

/* ── Busca por produto: toda promoção aparece, com opção ou com o motivo ── */
{
  const s = sugerir(item({
    precoCheio: 150, minimo: { valor: 100, fonte: "tabela", vigencia: null },
    promos: [
      black({ codigo: "DENTRO", status: "started", preco: 110, precoCheio: 150 }),
      promo({ codigo: "BOA", preco: 98, precoCheio: 150, sellerPct: 30, oferta: "O1" }),
      promo({ codigo: "CARA", preco: 120, precoCheio: 150, sellerPct: 20, oferta: "O2" }),
      promo({ codigo: "FURA", preco: 80, precoCheio: 150, sellerPct: 45, oferta: "O3" }),
      promo({ codigo: "PRE", tipo: "PRE_NEGOTIATED", preco: 95, precoCheio: 150, oferta: "O4" }),
      black({ codigo: "AGENDADA", status: "pending", preco: 90, precoCheio: 150 }),
      promo({ codigo: "CUPOM", tipo: "SELLER_COUPON_CAMPAIGN" }),
    ],
  }), P, {}, HOJE);
  const d = new Map(s.decisoes.map((x) => [x.promo.codigo, x]));
  assert.equal(s.decisoes.length, 7, "nenhuma promoção some");
  assert.ok(s.decisoes.every((x) => x.porque), "toda linha diz o porquê");
  assert.deepEqual([...d].map(([k, x]) => [k, x.opcao?.acao ?? null]), [["DENTRO", "baixar"], ["BOA", "aceitar"], ["CARA", "aceitar"], ["FURA", "aceitar"], ["PRE", null], ["AGENDADA", "reescrever"], ["CUPOM", null]]);
  assert.equal(d.get("BOA").opcao, s.recomendada);
  assert.equal(d.get("CARA").porque, "não baixa o preço de hoje");
  assert.ok(!s.opcoes.includes(d.get("CARA").opcao), "a lista de sugeridas não muda");
  const p = sugerir(item({ statusAnuncio: "pausado", promos: [black({})] }), P, {}, HOJE);
  assert.deepEqual(p.decisoes.map((x) => [x.opcao, x.porque]), [[null, "anúncio pausado"]]);
  assert.ok(casaBusca("colchao MLB-123", ["Colchão Probel", null, "MLB1234"]) && !casaBusca("colchão sofá", ["Colchão", null]));
}

/* ── Até onde desce: mínimo ou mínimo menos a tolerância, regra por regra ── */
{
  const i = item({
    precoCheio: 150, minimo: { valor: 100, fonte: "tabela", vigencia: null },
    promos: [
      black({ codigo: "CONVITE", tipo: "DEAL", minimo: 50, maximo: 140 }),
      black({ codigo: "NOAR", status: "started", preco: 120, precoCheio: 150 }),
      black({ codigo: "AGENDADA", status: "pending", preco: 120, precoCheio: 150 }),
    ],
  });
  const precos = (p) => new Map(sugerir(i, { ...P, toleranciaPct: 5, ...p }, {}, HOJE).decisoes.map((d) => [d.promo.codigo, d.opcao?.comprador ?? null]));
  assert.deepEqual([...precos({}).values()], [100, 100, 100], "sem escolher, tolerância não desce preço nosso");
  assert.deepEqual([...precos({ ateTolerancia: ["meta"] }).values()], [95, 100, 100]);
  assert.deepEqual([...precos({ ateTolerancia: ["meta", "baixar", "reescrever"] }).values()], [95, 95, 95]);
  const s = sugerir(i, { ...P, toleranciaPct: 5, ateTolerancia: ["meta"] }, {}, HOJE);
  assert.ok(s.marcada && s.noMinimo.includes(s.recomendada) && !s.foraDaTabela.length, "a pessoa escolheu: não é fora da tabela");
  /* Parado soma 5% para ACEITAR o teto do canal, mas não para descer por conta própria. */
  const parado = { ...i, vendas: { u7: 0, u30: 0, u90: 0, ultimaVenda: null } };
  assert.equal(sugerir(parado, { ...P, toleranciaPct: 5, ateTolerancia: ["meta"] }, {}, HOJE).recomendada.comprador, 95);
  const teto = sugerir({ ...parado, promos: [black({ codigo: "T", tipo: "DEAL", minimo: 50, maximo: 92 })] }, { ...P, toleranciaPct: 5, ateTolerancia: ["meta"] }, {}, HOJE);
  assert.ok(teto.recomendada.comprador === 92 && !teto.marcada, "abaixo da tolerância comum segue desmarcada");
  /* Margem é piso: a tolerância não fura. */
  assert.equal(sugerir({ ...i, minimo: null, custo: { mercadoria: 50, embalagem: 1, frete: 9, impostoPct: 6 }, margemMinimaPct: 10 },
    { ...P, baseMinimo: "margem", toleranciaPct: 5, ateTolerancia: ["meta"] }, {}, HOJE).recomendada.comprador, 82.76);
  assert.deepEqual(virarAlvo(virarAlvo(P, "meta"), "meta").ateTolerancia, []);
}

/* ── Aumento do mínimo: só com a regra ligada ── */
{
  const i = item({ precoCheio: 200, minimo: { valor: 100, fonte: "tabela", vigencia: null }, promos: [black({ codigo: "C", tipo: "DEAL", minimo: 50, maximo: 190 })] });
  const min = (p, a = {}) => sugerir(i, { ...P, ...p }, a, HOJE).minimo;
  assert.equal(min({}), 100, "empresa que nunca ligou");
  assert.equal(min({ aumentoMinimoPct: 5 }), 105);
  assert.equal(min({ aumentoMinimoPct: 5, regrasDesligadas: ["aumento"] }), 100);
  assert.equal(min({ aumentoMinimoPct: 5 }, { minimo: 90 }), 90, "o lápis não sobe");
  assert.equal(sugerir(i, { ...P, aumentoMinimoPct: 5 }, {}, HOJE).recomendada.comprador, 105);
  const ligada = virarRegra(P, "aumento");
  assert.equal(min(ligada), 105);
  assert.equal(min(virarRegra(ligada, "aumento")), 100);
  assert.equal(min(virarRegra(virarRegra(ligada, "aumento"), "aumento")), 105);
  const margem = { ...i, minimo: null, custo: { mercadoria: 50, embalagem: 1, frete: 9, impostoPct: 6 }, margemMinimaPct: 10 };
  assert.equal(sugerir(margem, { ...P, baseMinimo: "margem", aumentoMinimoPct: 5 }, {}, HOJE).minimo, 86.9, "a margem sobe também");
}

console.log("promoções sugeridas: ok");

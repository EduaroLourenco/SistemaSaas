import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { paginar } from "./paginar";
import { linhaDoPeso, linhaDosPedidos, reputacaoDoNivel, type Reputacao } from "@/lib/precificacao/frete-meli";

/**
 * A Fórmula base do Meli como tabela: o preço de cada SKU em cada faixa de
 * comissão, na versão vigente, mais o preço na alíquota cheia da versão
 * anterior — é como o dono vê "o que subiu" antes de abrir a Central.
 *
 * Recebe o cliente e a operação para rodar igual na página e no script que
 * monta a página solta com a chave de serviço.
 */

export type LinhaFaixas = {
  chave: string;
  titulo: string | null;
  mlbs: string[];
  /** Alíquota cheia do anúncio, em fração (0,115 clássico, 0,165 premium). */
  cheia: number;
  tipo: "classico" | "premium" | null;
  /** Antecipado, na ordem de `faixas`; nulo onde a base não tem preço. */
  precos: (number | null)[];
  /** Fluxo, na mesma ordem; nulo inteiro quando a empresa não tem essa tabela. */
  fluxo: (number | null)[] | null;
  /** Tabela na alíquota cheia, versão anterior. */
  antes: number | null;
  /** Peso cobrado no envio do Meli (linha da tabela); nulo sem pedido e sem peso. */
  envioLinha: number | null;
  /** De onde veio o peso: dos pedidos é o cobrado de fato; do cadastro é estimativa. */
  envioOrigem: "pedidos" | "cadastro" | null;
  envioReputacao: Reputacao;
  /** Quem entrega os anúncios: o Mercado Envios, o vendedor (próprio ou Flex), ou os dois. */
  envioMeli: boolean;
  envioProprio: boolean;
};

export type TabelaFaixas = {
  /** Vigência do Antecipado; nula quando só há Fluxo. */
  vigenteDe: string | null;
  /** Vigência do Fluxo; nula quando a empresa não tem essa tabela. */
  fluxoDe: string | null;
  anterior: string | null;
  faixas: number[];
  tolerancia: number;
  linhas: LinhaFaixas[];
};

const k3 = (v: number) => Math.round(Number(v) * 1000) / 1000;

async function ultimaVigencia(sb: SupabaseClient, tabela: string, operacao: string, antesDe?: string) {
  let q = sb.from(tabela).select("vigente_de").eq("operacao_id", operacao);
  q = antesDe ? q.lt("vigente_de", antesDe) : q.lte("vigente_de", new Date().toISOString().slice(0, 10));
  const { data } = await q.order("vigente_de", { ascending: false }).limit(1);
  return (data?.[0]?.vigente_de as string | undefined) ?? null;
}

export async function montarTabelaFaixas(sb: SupabaseClient, operacao: string): Promise<TabelaFaixas | null> {
  const vigenteDe = await ultimaVigencia(sb, "formula_base_precos", operacao);
  // Sem a migração 50 a consulta só falha e devolve nulo: tela segue sem Fluxo.
  const fluxoDe = await ultimaVigencia(sb, "formula_base_fluxo", operacao);
  if (!vigenteDe && !fluxoDe) return null;
  const anterior = vigenteDe ? await ultimaVigencia(sb, "formula_base_precos", operacao, vigenteDe) : null;

  // Em série: o banco é compartilhado, e são ~30 páginas na Probel.
  const precos = vigenteDe
    ? await paginar(() =>
        sb.from("formula_base_precos").select("chave,comissao,preco").eq("operacao_id", operacao).eq("vigente_de", vigenteDe)
      )
    : [];
  const fluxo = fluxoDe
    ? await paginar(() =>
        sb.from("formula_base_fluxo").select("chave,comissao,preco").eq("operacao_id", operacao).eq("vigente_de", fluxoDe)
      )
    : [];
  const antigos = anterior
    ? await paginar(() =>
        sb
          .from("formula_base_precos")
          .select("chave,comissao,preco")
          .eq("operacao_id", operacao)
          .eq("vigente_de", anterior)
          .in("comissao", [0.115, 0.165])
      )
    : [];
  const itens = vigenteDe
    ? await paginar(() =>
        sb.from("formula_base_itens").select("mlb,sku,comissao_padrao").eq("operacao_id", operacao).eq("vigente_de", vigenteDe)
      )
    : [];
  const anuncios = await paginar(() =>
    sb
      .from("anuncios")
      .select("id,codigo_externo,sku_canal,produto_id,titulo,tipo,status,logistica,conta_canal_id")
      .eq("operacao_id", operacao)
      .like("codigo_externo", "MLB%")
  );
  const produtos = await paginar(() => sb.from("produtos").select("id,sku,titulo,peso_kg,altura_cm,largura_cm,comprimento_cm").eq("operacao_id", operacao));
  const { data: canaisRaw } = await sb.from("canais").select("id,codigo").eq("operacao_id", operacao);
  const meliId = canaisRaw?.find((c) => c.codigo === "mercado_livre")?.id as string | undefined;
  // A tabela de envio em vigor começou em 24/08/2026: pedido anterior pagou outro preço.
  const desde = [new Date(Date.now() - 120 * 86_400_000).toISOString().slice(0, 10), "2026-08-24"].sort()[1];
  const pedidos = meliId
    ? ((await paginar(() =>
        sb
          .from("pedidos")
          .select("total,frete_vendedor,pedido_itens(anuncio_id,sku,quantidade)")
          .eq("operacao_id", operacao)
          .eq("canal_id", meliId)
          .eq("cancelado", false)
          .gt("frete_vendedor", 0)
          .gte("data", desde)
          .order("id")
      )) as unknown as { total: number; frete_vendedor: number; pedido_itens: { anuncio_id: string | null; sku: string | null; quantidade: number }[] }[])
    : [];
  const contas = [...new Set(anuncios.map((a) => String(a.conta_canal_id)))].filter((c) => c !== "null");
  const niveis = await Promise.all(
    contas.map(async (c) => {
      const { data } = await sb.from("conta_reputacao_diaria").select("nivel").eq("conta_canal_id", c).order("data", { ascending: false }).limit(1);
      return [c, reputacaoDoNivel(data?.[0]?.nivel as string | undefined)] as const;
    })
  );
  const reputacao = new Map<string, Reputacao>(niveis);
  const { data: op } = await sb.from("operacoes").select("promo_tolerancia_pct").eq("id", operacao).maybeSingle();

  const faixas = [...new Set([...precos, ...fluxo].map((p) => k3(p.comissao)))].sort((a, b) => a - b);
  const col = new Map(faixas.map((f, i) => [f, i]));
  const matriz = (rows: typeof precos) => {
    const m = new Map<string, (number | null)[]>();
    for (const p of rows) {
      const c = String(p.chave).toUpperCase();
      const l = m.get(c) ?? faixas.map(() => null);
      l[col.get(k3(p.comissao))!] = Number(p.preco);
      m.set(c, l);
    }
    return m;
  };
  const porChave = matriz(precos);
  const porChaveFluxo = matriz(fluxo);
  for (const c of porChaveFluxo.keys()) if (!porChave.has(c)) porChave.set(c, faixas.map(() => null));
  const antes = new Map(antigos.map((p) => [`${String(p.chave).toUpperCase()}|${k3(p.comissao)}`, Number(p.preco)]));
  const padraoMlb = new Map(itens.map((i) => [String(i.mlb), Number(i.comissao_padrao)]));

  // O anúncio ativo manda no título e no tipo; o resto completa.
  const ordem = (s: string | null) => (s === "ativo" ? 0 : 1);
  anuncios.sort((a, b) => ordem(a.status) - ordem(b.status));
  const porSku = new Map<string, typeof anuncios>();
  const porMlb = new Map<string, (typeof anuncios)[number]>();
  const skuDoProduto = new Map(produtos.map((p) => [String(p.id), String(p.sku ?? "").toUpperCase()]));
  const tituloDoSku = new Map(produtos.map((p) => [String(p.sku ?? "").toUpperCase(), p.titulo as string | null]));
  for (const a of anuncios) {
    porMlb.set(String(a.codigo_externo), a);
    const s = String(a.sku_canal ?? "").toUpperCase() || skuDoProduto.get(String(a.produto_id)) || "";
    if (s) porSku.set(s, [...(porSku.get(s) ?? []), a]);
  }

  // Só pedido de um item: com dois, não dá para saber quanto do frete é de cada um.
  const skuDoAnuncio = new Map(
    anuncios.map((a) => [String(a.id), String(a.sku_canal ?? "").toUpperCase() || skuDoProduto.get(String(a.produto_id)) || ""])
  );
  const vendasDoSku = new Map<string, { preco: number; frete: number }[]>();
  for (const p of pedidos) {
    const [i] = p.pedido_itens;
    if (p.pedido_itens.length !== 1 || !(i.quantidade > 0)) continue;
    const s = (i.anuncio_id && skuDoAnuncio.get(i.anuncio_id)) || String(i.sku ?? "").toUpperCase();
    if (!s) continue;
    vendasDoSku.set(s, [...(vendasDoSku.get(s) ?? []), { preco: Number(p.total) / i.quantidade, frete: Number(p.frete_vendedor) / i.quantidade }]);
  }
  const pesoDoSku = new Map(
    produtos.map((p) => [
      String(p.sku ?? "").toUpperCase(),
      Math.max(Number(p.peso_kg) || 0, ((Number(p.altura_cm) || 0) * (Number(p.largura_cm) || 0) * (Number(p.comprimento_cm) || 0)) / 6000),
    ])
  );
  /*
   * O peso do cadastro só estima onde acerta: colchão pesa 10 kg e paga por 50
   * de cubagem. Em 02/12/2026 ele batia em 12 de 12 SKUs da Imprimil e em 2 de
   * 81 da Probel — ali, estimar pelo cadastro prometia um recebe que não vem.
   */
  const medidos = new Map([...vendasDoSku].map(([s, v]) => [s, linhaDosPedidos(v)]));
  const comparaveis = [...medidos].filter(([s, m]) => m != null && (pesoDoSku.get(s) ?? 0) > 0);
  const acertos = comparaveis.filter(([s, m]) => linhaDoPeso(pesoDoSku.get(s)!) === m).length;
  const cadastroServe = comparaveis.length < 5 || acertos * 2 >= comparaveis.length;
  const PROPRIO = new Set(["default", "self_service"]);

  const linhas: LinhaFaixas[] = [];
  for (const [chave, ps] of porChave) {
    const lista = chave.startsWith("MLB") ? [porMlb.get(chave)].filter((a) => a != null) : porSku.get(chave.toUpperCase()) ?? [];
    const a = lista[0];
    const tipo = a?.tipo === "premium" ? "premium" : a?.tipo === "classico" ? "classico" : null;
    const cheia = k3((a && padraoMlb.get(String(a.codigo_externo))) || (tipo === "premium" ? 0.165 : 0.115));
    const skuEnvio = chave.startsWith("MLB") && a ? skuDoAnuncio.get(String(a.id)) ?? "" : chave.toUpperCase();
    const medida = medidos.get(skuEnvio) ?? null;
    const peso = cadastroServe ? pesoDoSku.get(skuEnvio) ?? 0 : 0;
    const ativos = lista.filter((x) => x.status === "ativo");
    const usados = ativos.length ? ativos : lista;
    const doMeli = usados.filter((x) => !PROPRIO.has(String(x.logistica)));
    linhas.push({
      chave,
      titulo: tituloDoSku.get(chave.toUpperCase())?.trim() || a?.titulo?.trim() || null,
      mlbs: lista.map((x) => String(x.codigo_externo)),
      cheia,
      tipo,
      precos: ps,
      fluxo: fluxoDe ? porChaveFluxo.get(chave) ?? faixas.map(() => null) : null,
      antes: antes.get(`${chave}|${cheia}`) ?? null,
      envioLinha: medida ?? (peso > 0 ? linhaDoPeso(peso) : null),
      envioOrigem: medida != null ? "pedidos" : peso > 0 ? "cadastro" : null,
      envioReputacao: reputacao.get(String(doMeli[0]?.conta_canal_id)) ?? "verde",
      envioMeli: !usados.length || doMeli.length > 0,
      envioProprio: doMeli.length < usados.length,
    });
  }
  linhas.sort((x, y) => x.chave.localeCompare(y.chave));

  return {
    vigenteDe,
    fluxoDe,
    anterior,
    faixas,
    tolerancia: Number(op?.promo_tolerancia_pct ?? 5) / 100,
    linhas,
  };
}

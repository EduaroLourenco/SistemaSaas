import "server-only";
import { createClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { FERRAMENTAS, executar } from "@/lib/ia/ferramentas";
import { carregarCanais } from "@/lib/dados/canais";
import { listarOperacoes, type Operacao } from "@/lib/dados/operacao";
import { meliGet } from "@/lib/meli/cliente";
import { clienteServidor } from "@/lib/supabase/servidor";
import { clientePrivilegiado } from "@/lib/supabase/privilegiado";
import { escopoCache } from "@/lib/supabase/escopo";
import { POST as enviarAceites } from "@/app/api/automacoes/enviar/route";

/**
 * As ferramentas que o ChatGPT enxerga pelo /api/mcp.
 *
 * Tudo roda COMO a pessoa que autorizou: uma sessão de verdade do Supabase
 * para o usuário dela, dentro do mesmo `escopoCache` que as telas em cache
 * usam. O RLS decide o que ela vê; nada aqui usa a service role para ler dado.
 */

/* ── Sessão do usuário ─────────────────────────────────────────────
 * Link mágico gerado e trocado no próprio servidor (nenhum e-mail sai):
 * é o que dá um token assinado pelo Supabase sem guardar senha nem segredo
 * novo. Fica em memória até 1 min antes de vencer (1 h).
 */
const sessoes = new Map<string, { token: string; ate: number }>();

async function tokenDoUsuario(uid: string) {
  const guardada = sessoes.get(uid);
  if (guardada && guardada.ate > Date.now() + 60_000) return guardada.token;
  const adm = clientePrivilegiado();
  const { data: u, error: e1 } = await adm.auth.admin.getUserById(uid);
  if (e1 || !u.user?.email) throw new Error("Usuário da conexão não existe mais na Gerizo. Conecte de novo.");
  const { data: link, error: e2 } = await adm.auth.admin.generateLink({ type: "magiclink", email: u.user.email });
  if (e2) throw new Error(`Não consegui abrir sessão: ${e2.message}`);
  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: v, error: e3 } = await anon.auth.verifyOtp({ type: "magiclink", token_hash: link.properties.hashed_token });
  if (e3 || !v.session) throw new Error(`Não consegui abrir sessão: ${e3?.message ?? "sem sessão"}`);
  sessoes.set(uid, { token: v.session.access_token, ate: (v.session.expires_at ?? 0) * 1000 });
  return v.session.access_token;
}

/* ── Catálogo ──────────────────────────────────────────────────── */

const OPERACAO = {
  operacao: {
    type: "string",
    description: "Empresa (id ou parte do nome, ex.: Probel, BdC). Sem isto, a de mais canais. Veja listar_empresas.",
  },
};
const LEITURA = { readOnlyHint: true, openWorldHint: false };

/** Só dado de negócio. Fora: credenciais, equipe, convites, folha, chave do relatório. */
const TABELAS: Record<string, string> = {
  pedidos: "um por pedido (data, total, cancelado, status, conta_canal_id, canal_id)",
  pedido_itens: "itens do pedido (pedido_id, sku, titulo, quantidade, total)",
  vendas_diarias: "venda consolidada por dia",
  produtos: "cadastro por SKU (custo_unitario, curva, marca, categoria, peso)",
  anuncios: "anúncios dos canais (MLB, status, tipo, conta_canal_id)",
  anuncio_desempenho_diario: "visitas, vendas e conversão por anúncio/dia",
  anuncio_desempenho_semanal: "o mesmo, por semana",
  anuncio_estoque_diario: "estoque por anúncio/dia",
  anuncio_catalogo_diario: "disputa de catálogo por dia",
  anuncio_ads: "Mercado Ads por anúncio",
  anuncio_precos_vitrine: "preço de vitrine lido",
  canais: "canais de venda",
  contas_canal: "contas por canal (nome, identificador = seller_id, reputacao, fulfillment)",
  conta_reputacao_diaria: "reputação por dia",
  metas: "meta mensal por canal",
  metas_diarias: "meta por dia",
  formula_base_precos: "tabelas de preço (vigente_de)",
  formula_base_itens: "preço por SKU/MLB em cada tabela",
  formula_base_fluxo: "fluxo × antecipado",
  preco_minimo: "preço mínimo por item",
  regras_promocao: "regras de aceite",
  promocoes_canal: "promoções do canal sincronizadas",
  promocao_canal_itens: "itens dessas promoções",
  historico_promocoes: "aceites feitos pela Gerizo",
  decisoes_promocao: "decisões participar/não",
  processamentos_promocao: "planilhas de promoção processadas",
  robo_promocoes: "robô de promoções",
  campanhas: "campanhas",
  campanha_itens: "itens das campanhas",
  folgas_campanha: "folgas de campanha",
  comissoes_canal: "comissão por canal",
  faixas_frete: "faixas de frete",
  lancamentos_financeiros: "financeiro",
  categorias_financeiras: "categorias do financeiro",
  estoque_saldos: "saldo de estoque",
  estoque_fontes: "de onde vem o estoque",
  planejamento_itens: "planejamento",
  visitas_mensais: "visitas por mês",
  fornecedores: "fornecedores",
  exclusoes_analise: "o que fica fora das análises",
  anotacoes: "anotações",
  glossario: "glossário",
  sincronizacoes: "quando cada fonte foi atualizada — confira antes de concluir",
  importacoes: "planilhas importadas",
};

const PROPRIAS = [
  {
    name: "listar_empresas",
    description: "As empresas (operações) que você acessa e as contas do Mercado Livre de cada uma, dizendo se o aceite de promoção pela Gerizo está liberado ou BLOQUEADO. Use o nome ou o id no parâmetro `operacao` das outras ferramentas.",
    inputSchema: { type: "object", properties: {} },
    annotations: LEITURA,
  },
  {
    name: "consultar_tabela",
    description:
      "Leitura livre de uma tabela do banco da Gerizo, já restrita à empresa escolhida. " +
      "Para ver as colunas, peça limite 1 sem `colunas`. Tabelas: " +
      Object.entries(TABELAS).map(([t, d]) => `${t} (${d})`).join("; ") + ".",
    inputSchema: {
      type: "object",
      properties: {
        ...OPERACAO,
        tabela: { type: "string", enum: Object.keys(TABELAS) },
        colunas: { type: "string", description: "Colunas separadas por vírgula. Padrão: todas." },
        filtros: {
          type: "array",
          items: {
            type: "object",
            properties: {
              coluna: { type: "string" },
              op: { type: "string", enum: ["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "in", "is"] },
              valor: { description: "Para `in`, uma lista. Para `is`, null/true/false. Datas em AAAA-MM-DD." },
            },
            required: ["coluna", "op", "valor"],
          },
        },
        ordem: { type: "string", description: "coluna ou coluna.desc" },
        limite: { type: "number", description: "1 a 1000 (padrão 200)" },
        offset: { type: "number" },
        contar: { type: "boolean", description: "Devolve também o total de linhas do filtro." },
      },
      required: ["tabela"],
    },
    annotations: LEITURA,
  },
  {
    name: "meli_consultar",
    description:
      "GET ao vivo na API do Mercado Livre, com o token da conta escolhida. Só caminhos de leitura liberados na Gerizo. Úteis: " +
      "/users/me; /items/bulk?ids=MLB1,MLB2 (até 20); /items/{MLB}/sale_price?context=channel_marketplace (preço que o comprador paga — /items dá o cheio); " +
      "/seller-promotions/items/{MLB}?app_version=v2 (promoções e convites do anúncio, com offer_id e preço proposto); " +
      "/seller-promotions/users/{seller_id}?app_version=v2; /seller-promotions/promotions/{id}/items?promotion_type=PRE_NEGOTIATED&app_version=v2&status=candidate; " +
      "/orders/search?seller={seller_id}&order.date_created.from=2026-12-01T00:00:00.000-03:00&sort=date_desc; " +
      "/items/{MLB}/visits/time_window?last=7&unit=day; /items/{MLB}/price_to_win?version=v2; /items/{MLB}/shipping_options; " +
      "/user-products/{id}/stock; /questions/search?seller_id={id}&status=UNANSWERED; /sites/MLB/search?q=...",
    inputSchema: {
      type: "object",
      properties: {
        ...OPERACAO,
        conta: { type: "string", description: "Conta do Mercado Livre (nome, ex.: SP, ou id). Com uma só, pode omitir." },
        caminho: { type: "string", description: "Caminho com a consulta, começando por /" },
      },
      required: ["caminho"],
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "aceitar_promocoes",
    description:
      "ESCREVE no Mercado Livre: põe anúncios em promoções. Só funciona nas contas com aceitePelaGerizo = liberado em listar_empresas: numa BLOQUEADA, avise o Eduardo de como liberar e não chame. Só quando o Eduardo pedir aceite pela API com todas as letras — o padrão é devolver a planilha. " +
      "Antes, leia os convites com meli_consultar (/seller-promotions/items/{MLB}?app_version=v2) e confira o preço contra a tabela e o mínimo. " +
      "A Gerizo relê cada item no canal antes de enviar: anúncio pausado, convite que sumiu ou preço que mudou desde a leitura ficam de fora, com o motivo. " +
      "Devolve item a item o que o canal respondeu. Até 100 itens por chamada, uma conta por vez.",
    inputSchema: {
      type: "object",
      properties: {
        ...OPERACAO,
        conta: { type: "string", description: "Conta do Mercado Livre (nome ou id)." },
        itens: {
          type: "array",
          items: {
            type: "object",
            properties: {
              mlb: { type: "string" },
              promocao: { type: "string", description: "id da promoção (ex.: P-MLB18373138); em PRICE_DISCOUNT, o tipo" },
              tipo: { type: "string", description: "PRE_NEGOTIATED, SMART, DEAL, SELLER_CAMPAIGN, MARKETPLACE_CAMPAIGN, PRICE_MATCHING, LIGHTNING…" },
              oferta: { type: "string", description: "offer_id (ou ref_id) do convite. Obrigatório fora de MARKETPLACE_CAMPAIGN." },
              preco_do_canal: { type: "number", description: "Preço que o canal propôs e que o Eduardo aprovou. Se mudou, o item não vai." },
              preco: { type: "number", description: "Só em DEAL, SELLER_CAMPAIGN e PRICE_DISCOUNT: o preço que nós definimos (nunca acima do teto do canal)." },
              estoque: { type: "number", description: "Só em relâmpago/oferta do dia que pede quantidade." },
            },
            required: ["mlb", "promocao", "tipo"],
          },
        },
      },
      required: ["conta", "itens"],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
];

export const CATALOGO = [
  ...FERRAMENTAS.map((f) => ({
    name: f.name,
    description: f.description,
    inputSchema: { ...f.input_schema, properties: { ...f.input_schema.properties, ...OPERACAO } },
    annotations: LEITURA,
  })),
  ...PROPRIAS,
];

/* ── Execução ──────────────────────────────────────────────────── */

type Args = Record<string, unknown>;

export async function chamar(uid: string, nome: string, args: Args): Promise<unknown> {
  const token = await tokenDoUsuario(uid);
  /* listarOperacoes lê sem estreitar (todasOperacoes), mas o escopo exige uma empresa: vai vazia. */
  const vazia: Operacao = { id: "", nome: "", canais: 0, organizacaoId: "", empresa: "" };
  const ops = await escopoCache.run({ token, operacao: vazia }, listarOperacoes);
  if (nome === "listar_empresas") return contasDeAceite(token, ops);
  const operacao = escolher(ops, args.operacao);
  return escopoCache.run({ token, operacao }, async () => {
    if (nome === "consultar_tabela") return consultarTabela(args);
    if (nome === "meli_consultar") return meliConsultar(args);
    if (nome === "aceitar_promocoes") return aceitar(args);
    if (FERRAMENTAS.some((f) => f.name === nome)) return { empresa: `${operacao.empresa} / ${operacao.nome}`, dados: await executar(nome, args) };
    throw new Error(`Ferramenta desconhecida: ${nome}`);
  });
}

/**
 * Empresas e contas do Mercado Livre, com o aceite pela Gerizo liberado ou não.
 *
 * Vai na primeira ferramenta (e na tela de autorização) de propósito: o
 * agente tem de saber ANTES de propor um aceite que a conta está travada,
 * e não descobrir depois de o Eduardo já ter dito sim.
 */
export const LIBERAR = "Gerizo › Integrações › Canais e contas › Permitir alterações";

export async function contasDeAceite(token: string, ops: Operacao[]) {
  return Promise.all(
    ops.map(async (o) => ({
      id: o.id,
      empresa: o.empresa,
      nome: o.nome,
      contasMercadoLivre: (await escopoCache.run({ token, operacao: o }, carregarCanais)).contas
        .filter((c) => c.canalCodigo === "mercado_livre")
        .map((c) => ({
          conta: c.nome,
          id: c.id,
          aceitePelaGerizo: c.escrita?.conectada === true ? "liberado" : `BLOQUEADO — para liberar: ${LIBERAR}`,
        })),
    }))
  );
}

function escolher(ops: Operacao[], pedido: unknown): Operacao {
  if (!ops.length) throw new Error("Seu usuário não participa de nenhuma empresa na Gerizo.");
  if (typeof pedido !== "string" || !pedido.trim()) return [...ops].sort((a, b) => b.canais - a.canais)[0];
  const q = pedido.trim().toLowerCase();
  const exata = ops.find((o) => o.id === pedido.trim());
  const achadas = exata ? [exata] : ops.filter((o) => `${o.empresa} ${o.nome}`.toLowerCase().includes(q));
  if (achadas.length === 1) return achadas[0];
  throw new Error(
    `${achadas.length ? "Mais de uma" : "Nenhuma"} empresa para "${pedido}". Opções: ` +
      ops.map((o) => `${o.empresa} / ${o.nome} (${o.id})`).join("; ")
  );
}

const NOME = /^[a-z_][a-z0-9_]*$/;
const OPS = new Set(["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "in", "is"]);

async function consultarTabela(a: Args) {
  const tabela = String(a.tabela ?? "");
  if (!(tabela in TABELAS)) throw new Error(`Tabela fora da lista. Liberadas: ${Object.keys(TABELAS).join(", ")}`);
  const colunas = typeof a.colunas === "string" && a.colunas.trim() ? a.colunas.trim() : "*";
  /* Sem parênteses: embutir relação abriria tabela fora da lista. */
  if (!/^[a-z0-9_,\s*]+$/i.test(colunas)) throw new Error("colunas: só nomes separados por vírgula.");
  const limite = Math.min(Math.max(Math.floor(Number(a.limite)) || 200, 1), 1000);
  const offset = Math.max(Math.floor(Number(a.offset)) || 0, 0);

  const sb = await clienteServidor();
  let q = sb.from(tabela).select(colunas, a.contar ? { count: "exact" } : undefined);
  for (const f of Array.isArray(a.filtros) ? (a.filtros as Args[]) : []) {
    const coluna = String(f?.coluna ?? "");
    const op = String(f?.op ?? "");
    if (!NOME.test(coluna) || !OPS.has(op)) throw new Error(`Filtro inválido: ${JSON.stringify(f)}`);
    const v = op === "in"
      ? `(${(Array.isArray(f.valor) ? f.valor : [f.valor]).map((x) => JSON.stringify(String(x))).join(",")})`
      : f.valor === null ? "null" : String(f.valor);
    q = q.filter(coluna, op, v);
  }
  if (typeof a.ordem === "string" && a.ordem) {
    const m = a.ordem.match(/^([a-z_][a-z0-9_]*)(?:\.(asc|desc))?$/);
    if (!m) throw new Error("ordem: coluna ou coluna.desc");
    q = q.order(m[1], { ascending: m[2] !== "desc" });
  }
  const { data, error, count } = await q.range(offset, offset + limite - 1);
  if (error) throw new Error(error.message);
  return { tabela, linhas: data.length, total: count ?? undefined, maisLinhas: data.length === limite, dados: data };
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

async function contaMeli(pedido: unknown) {
  const { contas } = await carregarCanais();
  const ml = contas.filter((c) => c.canalCodigo === "mercado_livre");
  const q = typeof pedido === "string" ? semAcento(pedido) : "";
  /* "SP" e "prazo" bastam: apelido exato, ou parte do nome, ou as iniciais (São Paulo → sp). */
  const achadas = !q ? ml : ml.filter((c) => {
    const nome = semAcento(c.nome);
    const iniciais = nome.split(/[^a-z0-9]+/).filter(Boolean).map((p) => p[0]).join("");
    return c.id === q || c.apelidos.some((a) => semAcento(a) === q) || nome.includes(q) || iniciais.startsWith(q);
  });
  if (achadas.length === 1) return achadas[0];
  throw new Error(
    `${achadas.length ? "Mais de uma" : "Nenhuma"} conta do Mercado Livre${q ? ` para "${pedido}"` : ""}. Contas: ` +
      (ml.map((c) => `${c.nome} (${c.id})`).join("; ") || "nenhuma nesta empresa")
  );
}

async function meliConsultar(a: Args) {
  const caminho = String(a.caminho ?? "");
  /* A etiqueta é GET com efeito (marca o envio como impresso no Meli). */
  if (!caminho.startsWith("/") || caminho.startsWith("/shipment_labels")) throw new Error("Caminho inválido.");
  const conta = await contaMeli(a.conta);
  return meliGet(caminho, conta.id, caminho.startsWith("/marketplace/advertising") ? { "api-version": "2" } : {});
}

const numero = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/* O mesmo caminho do botão de aceite da tela: permissão, releitura ao vivo, histórico. */
async function aceitar(a: Args) {
  const conta = await contaMeli(a.conta);
  if (conta.escrita?.conectada !== true) {
    throw new Error(
      `NADA FOI ENVIADO. A conta ${conta.nome} está BLOQUEADA para aceite pela Gerizo. ` +
        `Para liberar: ${LIBERAR}. Avise o Eduardo e não tente por outro caminho.`
    );
  }
  const itens = Array.isArray(a.itens) ? (a.itens as Args[]) : [];
  if (!itens.length || itens.length > 100) throw new Error("Mande de 1 a 100 itens por vez.");
  const pedidos = itens.map((i) => ({
    mlb: String(i.mlb ?? "").toUpperCase(),
    promocao: String(i.promocao ?? ""),
    tipo: String(i.tipo ?? "").toUpperCase(),
    oferta: i.oferta ? String(i.oferta) : null,
    preco: numero(i.preco),
    estoque: numero(i.estoque),
    tetoDoCanal: numero(i.preco_do_canal),
  }));
  const r = await enviarAceites(
    new NextRequest("http://gerizo.interno/api/automacoes/enviar", {
      method: "POST",
      body: JSON.stringify({ conta: conta.id, itens: pedidos, confirmar: true, conferir: true }),
    })
  );
  const corpo = await r.json();
  if (!r.ok) throw new Error(corpo.erro ?? `HTTP ${r.status}`);
  return corpo;
}

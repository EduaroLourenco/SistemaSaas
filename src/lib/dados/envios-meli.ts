import "server-only";
import { operacaoPadrao } from "./operacao";
import { integracoesDoProvedor } from "@/lib/integracoes/cofre";
import { meliGet } from "@/lib/meli/cliente";
import { clientePrivilegiado } from "@/lib/supabase/privilegiado";
import { clienteServidor } from "@/lib/supabase/servidor";
import { lerReputacao, type ReputacaoBruta, type ReputacaoMeli, type StatusManual } from "@/lib/envios/reputacao";

/**
 * Envios do Mercado Livre: o que está pago e ainda não saiu, e até quando.
 *
 * O prazo vem de duas fontes, porque as duas contas despacham diferente:
 *
 * - **canal** — `/shipments/{id}/sla`. É o limite de despacho que o Meli
 *   calcula para quem envia pelo Mercado Envios (conta de São Paulo).
 * - **prazo** — conta a prazo (envio próprio, sob encomenda): o sla responde
 *   404, e o limite é a compra + o manuseio que o Meli recebeu.
 * - **entrega** — conta a prazo sem manuseio (desde a Intelipost): o Meli não
 *   tem data de despacho, só a entrega prometida, e atraso é passar dela.
 *
 * Só entram pedidos pagos com envio `ready_to_ship` ou `pending`.
 */

export type EnvioMeli = {
  conta: string;
  /** Id da conta de canal, para pedir a etiqueta na conta certa. Ausente em retrato antigo. */
  contaId?: string;
  /** Id do envio no Meli (shipping.id). Ausente em retrato antigo. */
  envio?: number | null;
  /** Substatus cru do envio: diz se a etiqueta já pode ser baixada. */
  substatus?: string;
  pedido: number;
  /** O número que o painel do Meli mostra: o do pacote, ou o do pedido se não houver. */
  venda?: number;
  /** Já saiu da mão do vendedor: fica fora dos pendentes e dos atrasados. */
  saiu?: boolean;
  /** Data da compra, ISO com fuso. */
  compra: string;
  /** Prazo do pedido, ISO com -03:00: para despachar, ou para entregar se origem = entrega. Nulo = o canal não informou. */
  limite: string | null;
  /** canal = sla do Meli; prazo = manuseio informado; entrega = o Meli só tem a entrega prometida. */
  origem: "canal" | "prazo" | "entrega" | null;
  /** Dias de calendário até o limite, em Brasília. Negativo = atrasado. */
  dias: number | null;
  /** O que falta para sair, em palavras do operador. */
  situacao: string;
  comprador: string | null;
  /** Quem recebe, do endereço do envio. Ausente em retrato antigo. */
  cliente?: string | null;
  /** Último dia da entrega prometida ao comprador, AAAA-MM-DD. */
  entrega?: string | null;
  /** me2 = Mercado Envios (o Meli mede o despacho); me1 = envio próprio. */
  logistica?: string | null;
  /** Código de rastreio. Nulo = o Meli ainda não gerou. Ausente em retrato antigo. */
  rastreio?: string | null;
  transportadora?: string | null;
  /** Venda cancelada depois de sair (devolução, reembolso). */
  cancelada?: boolean;
  /** O que o Meli já registrou depois da saída, com a data (ISO). Só em `despachados`. */
  meli?: {
    status: "despachado" | "entregue" | "nao_entregue";
    despachadoEm: string | null;
    entregueEm: string | null;
    /** Despachou depois do limite. Mercado Envios: o que o Meli conta (sla). Envio próprio: data de saída contra a prometida. */
    atrasou?: boolean | null;
  };
  itens: { titulo: string; sku: string | null; quantidade: number }[];
  total: number;
};

export type DadosEnvios = {
  hoje: string;
  contas: string[];
  envios: EnvioMeli[];
  /** Ainda sem baixa no Meli, mas já postados, coletados ou no centro de distribuição. */
  enviados?: EnvioMeli[];
  /** Contas que não responderam, com o motivo. */
  falhas: { conta: string; motivo: string }[];
  geradoEm: string;
  /** Já despachados pelo Meli (em trânsito) e entregues nos últimos 3 dias. Com histórico, os entregues de 90 dias. Fora de Envios. */
  despachados?: EnvioMeli[];
  /** Falso enquanto os 90 dias ainda estão sendo lidos. Só com histórico. */
  historicoCompleto?: boolean;
  /** Reputação de cada conta na hora do retrato. Ausente em retrato antigo. */
  reputacao?: { conta: string; contaId: string; rep: ReputacaoMeli | null }[];
  /** Status que a logística marca à mão, por pedido. Não vai ao Meli. */
  status?: Record<string, { s: StatusManual; em: string; por: string | null }>;
};

type Ordem = {
  id: number;
  status?: string;
  pack_id?: number | null;
  date_created: string;
  total_amount?: number;
  buyer?: { nickname?: string };
  shipping?: { id?: number };
  order_items?: { quantity?: number; manufacturing_days?: number | null; item?: { title?: string; seller_sku?: string | null } }[];
};

/*
 * Prazo do envio próprio (conta a prazo).
 *
 * Até 19/11 o Meli recebia manuseio e transporte separados
 * (`estimated_delivery_time.schedule` = horas de produção) ou o pedido trazia
 * `manufacturing_days`. Desde que a Intelipost passou a cotar o frete, chega
 * um prazo único em `shipping`, o manuseio vem zerado e o Meli não tem data de
 * despacho: o painel dele só diz "despache para que chegue em 28/12". Então o
 * prazo é a entrega prometida, e atraso é passar dela — nada de data inventada.
 */
const somarHoras = (iso: string, h: number) => brt(Date.parse(iso) + h * 3600_000).slice(0, 19) + "-03:00";
const fimDoDia = (dia: string) => `${dia}T23:59:59-03:00`;
export function limiteProprio(criado: string, schedule: number | null | undefined, o: Ordem, entregaMe1: string | null): { limite: string; origem: "prazo" | "entrega" } | null {
  if (schedule != null) return { limite: somarHoras(criado, schedule), origem: "prazo" };
  const fab = o.order_items?.find((i) => i.manufacturing_days)?.manufacturing_days;
  if (fab) return { limite: somarHoras(criado, fab * 24), origem: "prazo" };
  return entregaMe1 ? { limite: fimDoDia(entregaMe1), origem: "entrega" } : null;
}

/* Retrato e histórico gravados até 07/12/2026 trazem o limite de 10 dias que a Gerizo inventava ("estimado").
   ponytail: some depois de 07/03/2027, quando o histórico de 90 dias tiver virado. */
export const semEstimado = (e: EnvioMeli): EnvioMeli =>
  (e.origem as string) !== "estimado" ? e : {
    ...e,
    limite: e.entrega ? fimDoDia(e.entrega) : null,
    origem: e.entrega ? "entrega" : null,
    ...(e.meli ? { meli: { ...e.meli, atrasou: null } } : {}),
  };

const SITUACAO: Record<string, string> = {
  invoice_pending: "Falta emitir a nota",
  in_packing_list: "Pronto para enviar",
  ready_for_dropoff: "Pronto para postar",
  ready_to_print: "Etiqueta para imprimir",
  printed: "Etiqueta impressa",
  buffered: "Aguardando liberação",
  shipment_paid: "Em produção",
  waiting_for_payment: "Aguardando pagamento",
  in_warehouse: "No centro do Meli",
};

/* O pacote já saiu da mão do vendedor, mas o status segue `ready_to_ship`. */
const JA_SAIU: Record<string, string> = {
  in_hub: "Entregue ao Meli",
  dropped_off: "Postado",
  picked_up: "Coletado",
};

function separar(lista: EnvioMeli[]) {
  return { envios: lista.filter((e) => !e.saiu), enviados: lista.filter((e) => e.saiu) };
}

const brt = (ms: number) => new Date(ms - 3 * 3600_000).toISOString();
const dias = (a: string, b: string) =>
  Math.round((Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 86_400_000);

type PrazoEntrega = { schedule?: number | null; date?: string | null; offset?: { date?: string | null } | null };
/** O Meli promete um intervalo ("entre 30/11 e 02/12"): `date` é o começo e `offset.date` o fim. */
const fimDaPrevisao = (p?: PrazoEntrega) => (p?.offset?.date ?? p?.date)?.slice(0, 10) ?? null;

const DIAS_HISTORICO = 90;
const desdeDias = (n: number) => brt(Date.now() - n * 86_400_000).slice(0, 19) + ".000-03:00";

/* Onde o pacote está, depois de sair. */
const SITUACAO_TRANSITO: Record<string, string> = {
  out_for_delivery: "Saiu para entrega",
  soon_deliver: "Perto da entrega",
  receiver_absent: "Destinatário ausente",
  waiting_for_withdrawal: "Aguardando retirada",
  delayed: "Atrasado no transporte",
  returning_to_sender: "Voltando para nós",
  returned: "Devolvido",
};

/** Pedido que já saiu. O /shipments sem x-format-new é o que traz as datas (status_history). */
async function lerDespachado(o: Ordem, contaId: string, conta: string, status: "shipped" | "delivered" | "not_delivered"): Promise<{ item: EnvioMeli; lido: boolean }> {
  const sh = o.shipping?.id
    ? await meliGet<{
        mode?: string;
        substatus?: string | null;
        tracking_number?: string | null;
        tracking_method?: string | null;
        status_history?: { date_shipped?: string | null; date_delivered?: string | null };
        receiver_address?: { receiver_name?: string };
        date_created?: string;
        shipping_option?: { estimated_delivery_time?: PrazoEntrega };
      }>(`/shipments/${o.shipping.id}`, contaId).catch(() => null)
    : null;
  const despachadoEm = sh?.status_history?.date_shipped ?? null;
  let limite: string | null = null;
  let origem: EnvioMeli["origem"] = null;
  let atrasou: boolean | null = null;
  let lido = Boolean(sh);
  if (sh?.mode === "me2" && o.shipping?.id) {
    /* 404 é "não tem"; outro erro é leitura falha, e o histórico tenta de novo. */
    const sla = await meliGet<{ status?: string; expected_date?: string }>(`/shipments/${o.shipping.id}/sla`, contaId).catch((e: unknown) => {
      if (!/HTTP 404/.test(String(e))) lido = false;
      return null;
    });
    limite = sla?.expected_date ?? null;
    origem = limite ? "canal" : null;
    atrasou = sla?.status ? sla.status === "delayed" : null;
  } else if (sh) {
    /* Envio próprio: saída atrasada só existe contra o manuseio informado.
       Contra a entrega prometida, quem responde é a data de chegada. */
    const entregaMe1 = sh.mode === "me1" ? fimDaPrevisao(sh.shipping_option?.estimated_delivery_time) : null;
    const p = limiteProprio(sh.date_created ?? o.date_created, sh.shipping_option?.estimated_delivery_time?.schedule, o, entregaMe1);
    if (p) ({ limite, origem } = p);
    if (origem === "prazo" && limite && despachadoEm) atrasou = brt(Date.parse(despachadoEm)).slice(0, 10) > limite.slice(0, 10);
  }
  const passo = SITUACAO_TRANSITO[sh?.substatus ?? ""];
  return {
    lido,
    item: {
      conta, contaId, envio: o.shipping?.id ?? null, pedido: o.id, venda: o.pack_id ?? o.id, saiu: true,
      compra: o.date_created, limite, origem, dias: null,
      situacao: status === "delivered" ? "Entregue" : status === "not_delivered" ? (passo ?? "Não entregue") : (passo ?? "A caminho"),
      comprador: o.buyer?.nickname ?? null,
      cliente: sh?.receiver_address?.receiver_name ?? null,
      entrega: fimDaPrevisao(sh?.shipping_option?.estimated_delivery_time),
      logistica: sh?.mode ?? null,
      rastreio: sh?.tracking_number ?? null,
      transportadora: sh?.tracking_method ?? null,
      ...(o.status === "cancelled" ? { cancelada: true } : {}),
      meli: {
        status: status === "delivered" ? "entregue" : status === "not_delivered" ? "nao_entregue" : "despachado",
        despachadoEm, entregueEm: sh?.status_history?.date_delivered ?? null, atrasou,
      },
      itens: (o.order_items ?? []).map((i) => ({ titulo: i.item?.title ?? "", sku: i.item?.seller_sku ?? null, quantidade: Number(i.quantity ?? 0) })),
      total: Number(o.total_amount ?? 0),
    },
  };
}

async function doConta(contaId: string, nome: string, hoje: string): Promise<{ envios: EnvioMeli[]; despachados: EnvioMeli[]; rep: ReputacaoMeli | null }> {
  /* Sem o cache de vendedor(): a reputação muda todo dia. */
  const v = await meliGet<{ id: number; seller_reputation?: ReputacaoBruta }>("/users/me", contaId);
  const saida: EnvioMeli[] = [];

  for (const status of ["ready_to_ship", "pending"]) {
    for (let offset = 0; offset < 500; offset += 50) {
      const q = new URLSearchParams({
        seller: String(v.id),
        "order.status": "paid",
        "shipping.status": status,
        sort: "date_asc",
        limit: "50",
        offset: String(offset),
      });
      const r = await meliGet<{ results?: Ordem[] }>(`/orders/search?${q}`, contaId);
      const pagina = r.results ?? [];

      for (const o of pagina) {
        const envio = o.shipping?.id;
        let limite: string | null = null;
        let origem: EnvioMeli["origem"] = null;
        let sub = "";
        let saiu = false;
        let lido = !envio;
        let cliente: string | null = null;
        let entrega: string | null = null;
        let logistica: string | null = null;
        let rastreio: string | null = null;
        let transportadora: string | null = null;

        if (envio) {
          const sla = await meliGet<{ expected_date?: string; last_updated?: string }>(`/shipments/${envio}/sla`, contaId).catch(() => null);
          const sh = await meliGet<{
            substatus?: string;
            date_created?: string;
            lead_time?: { estimated_delivery_time?: PrazoEntrega };
            logistic?: { mode?: string };
            destination?: { receiver_name?: string };
            tracking_number?: string | null;
            tracking_method?: string | null;
          }>(`/shipments/${envio}`, contaId, { "x-format-new": "true" }).catch(() => null);
          lido = Boolean(sh);
          sub = sh?.substatus ?? "";
          cliente = sh?.destination?.receiver_name ?? null;
          entrega = fimDaPrevisao(sh?.lead_time?.estimated_delivery_time);
          logistica = sh?.logistic?.mode ?? null;
          rastreio = sh?.tracking_number ?? null;
          transportadora = sh?.tracking_method ?? null;
          /* Coletado e a API ainda não soube. Na coleta (cross_docking) o
             envio fica em `ready_to_ship/in_packing_list` por dias, enquanto
             o painel já mostra "A caminho"; o que muda é o sla, que o Meli
             fecha logo depois da coleta. Sla mexido depois do limite com o
             envio na lista de coleta = já saiu. */
          saiu =
            sub in JA_SAIU ||
            (sub === "in_packing_list" &&
              Boolean(sla?.expected_date && sla.last_updated) &&
              Date.parse(sla!.last_updated!) > Date.parse(sla!.expected_date!));
          if (sla?.expected_date) {
            limite = sla.expected_date;
            origem = "canal";
          } else if (sh) {
            const p = limiteProprio(sh.date_created ?? o.date_created, sh.lead_time?.estimated_delivery_time?.schedule, o, logistica === "me1" ? entrega : null);
            if (p) ({ limite, origem } = p);
          }
        }

        saida.push({
          conta: nome,
          contaId,
          envio: envio ?? null,
          substatus: sub,
          pedido: o.id,
          venda: o.pack_id ?? o.id,
          saiu,
          compra: o.date_created,
          limite,
          origem,
          dias: limite && !saiu ? dias(limite.slice(0, 10), hoje) : null,
          situacao: saiu
            ? (JA_SAIU[sub] ?? "Coletado")
            : !lido
              ? "Situação não lida"
              : (SITUACAO[sub] ?? (status === "ready_to_ship" ? "Pronto para enviar" : "Aguardando envio")),
          comprador: o.buyer?.nickname ?? null,
          cliente,
          entrega,
          logistica,
          rastreio,
          transportadora,
          itens: (o.order_items ?? []).map((i) => ({
            titulo: i.item?.title ?? "",
            sku: i.item?.seller_sku ?? null,
            quantidade: Number(i.quantity ?? 0),
          })),
          total: Number(o.total_amount ?? 0),
        });
      }
      if (pagina.length < 50) break;
    }
  }
  /*
   * O que já saiu, para Pedidos marcar sozinho. Entregues, só os mexidos nos
   * últimos 3 dias: o resto vem de `atualizarHistorico`.
   */
  const despachados: EnvioMeli[] = [];
  for (const status of ["shipped", "delivered"] as const) {
    const filtro: Record<string, string> =
      status === "delivered"
        ? { "order.date_last_updated.from": desdeDias(3) }
        : { "order.date_created.from": desdeDias(DIAS_HISTORICO) };
    for (let offset = 0; offset < 1000; offset += 50) {
      const q = new URLSearchParams({ seller: String(v.id), "order.status": "paid", "shipping.status": status, sort: "date_desc", limit: "50", offset: String(offset), ...filtro });
      const pagina = (await meliGet<{ results?: Ordem[] }>(`/orders/search?${q}`, contaId)).results ?? [];
      for (const o of pagina) {
        const e = await lerDespachado(o, contaId, nome, status);
        despachados.push(e.item);
      }
      if (pagina.length < 50) break;
    }
  }
  return { envios: saida, despachados, rep: lerReputacao(v.seller_reputation) };
}

/*
 * Os envios são um RETRATO, não uma consulta ao vivo.
 *
 * Cada pedido custa até duas chamadas à cota compartilhada, e abrir a tela
 * no celular esperava todas elas. Agora o retrato é tirado nos horários do
 * bloco "Envios" (madrugada, manhã, 14h, 15h e 16h) ou quando alguém pede
 * pela atualização manual, e a tela só lê. Mora em `agendamentos` com
 * tipo "envios", uma linha por empresa.
 */
const TIPO = "envios";

export async function atualizarEnvios(operacaoId: string): Promise<DadosEnvios> {
  const hoje = brt(Date.now()).slice(0, 10);
  const integs = (await integracoesDoProvedor("mercado_livre", operacaoId)).filter((i) => i.ref);
  const falhas: DadosEnvios["falhas"] = [];

  const porConta = await Promise.all(
    integs.map((i) =>
      doConta(i.contaCanalId, i.nome, hoje).catch((e: unknown) => {
        falhas.push({ conta: i.nome, motivo: e instanceof Error ? e.message : "falha ao consultar" });
        return { envios: [] as EnvioMeli[], despachados: [] as EnvioMeli[], rep: null };
      })
    )
  );

  const v: DadosEnvios = {
    hoje,
    contas: integs.map((i) => i.nome),
    ...separar(porConta.flatMap((c) => c.envios)),
    despachados: porConta.flatMap((c) => c.despachados),
    reputacao: integs.map((i, k) => ({ conta: i.nome, contaId: i.contaCanalId, rep: porConta[k].rep })),
    falhas,
    geradoEm: new Date().toISOString(),
  };
  const sb = clientePrivilegiado();
  const { data: atual } = await sb.from("agendamentos").select("id").eq("operacao_id", operacaoId).eq("tipo", TIPO).limit(1).maybeSingle();
  const linha = { operacao_id: operacaoId, tipo: TIPO, cron: "bloco envios", descricao: "Retrato dos envios do Mercado Livre", config: v, ultimo_disparo: v.geradoEm };
  const { error } = atual
    ? await sb.from("agendamentos").update(linha).eq("id", atual.id)
    : await sb.from("agendamentos").insert(linha);
  if (error) throw new Error(`Não consegui guardar os envios: ${error.message}`);
  return v;
}

/*
 * Histórico de 90 dias: entregues e não entregues.
 *
 * Linha própria em `agendamentos`. Entrega não muda mais, então cada pedido
 * é lido uma vez só: a primeira carga leva minutos (por isso o prazo e a
 * continuação), as seguintes só os novos. Vendas canceladas depois de entregar
 * entram também, marcadas.
 */
const TIPO_HISTORICO = "envios-historico";
type Historico = { itens: EnvioMeli[]; completo: boolean };

async function lerHistorico(operacaoId: string): Promise<{ id: string | null; h: Historico }> {
  const { data, error } = await clientePrivilegiado().from("agendamentos").select("id,config").eq("operacao_id", operacaoId).eq("tipo", TIPO_HISTORICO).limit(1).maybeSingle();
  if (error) throw new Error(`Não consegui ler o histórico de envios: ${error.message}`);
  return { id: (data?.id as string) ?? null, h: (data?.config as Historico) ?? { itens: [], completo: false } };
}

export async function atualizarHistorico(operacaoId: string, ate: number): Promise<{ itens: number; novos: number; completo: boolean; falhas: string[] }> {
  const sb = clientePrivilegiado();
  const { id, h } = await lerHistorico(operacaoId);
  const { data: ret } = await sb.from("agendamentos").select("config").eq("operacao_id", operacaoId).eq("tipo", TIPO).limit(1).maybeSingle();
  const corte = Date.now() - DIAS_HISTORICO * 86_400_000;
  const mapa = new Map(h.itens.filter((e) => Date.parse(e.compra) >= corte).map((e) => [e.pedido, e]));
  /* O retrato acabou de ler os entregues recentes: não pergunta de novo. */
  const recentes = new Map(((ret?.config as DadosEnvios | undefined)?.despachados ?? [])
    .filter((e) => e.rastreio && e.meli?.status === "entregue").map((e) => [e.pedido, e]));
  const falhas: string[] = [];
  let novos = 0;
  let parou = false;

  for (const i of (await integracoesDoProvedor("mercado_livre", operacaoId)).filter((x) => x.ref)) {
    try {
      const v = await meliGet<{ id: number }>("/users/me", i.contaCanalId);
      for (const status of ["delivered", "not_delivered"] as const) {
        const esperado = status === "delivered" ? "entregue" : "nao_entregue";
        for (let offset = 0; !parou; offset += 50) {
          const q = new URLSearchParams({ seller: String(v.id), "shipping.status": status, "order.date_created.from": desdeDias(DIAS_HISTORICO), sort: "date_desc", limit: "50", offset: String(offset) });
          const pagina = (await meliGet<{ results?: Ordem[] }>(`/orders/search?${q}`, i.contaCanalId)).results ?? [];
          for (const o of pagina) {
            const velho = mapa.get(o.id) ?? (status === "delivered" ? recentes.get(o.id) : undefined);
            if (velho?.meli?.status === esperado) {
              mapa.set(o.id, { ...velho, conta: i.nome, cancelada: o.status === "cancelled" || undefined });
              continue;
            }
            if (Date.now() > ate) { parou = true; break; }
            const r = await lerDespachado(o, i.contaCanalId, i.nome, status);
            /* Leitura que falhou fica de fora, para a próxima rodada tentar. */
            if (r.lido) { mapa.set(o.id, r.item); novos++; }
          }
          if (pagina.length < 50) break;
        }
      }
    } catch (e) {
      falhas.push(`${i.nome}: ${e instanceof Error ? e.message : "falha ao ler o histórico"}`);
    }
    if (parou) break;
  }

  const config: Historico = { itens: [...mapa.values()], completo: h.completo || (!parou && !falhas.length) };
  const linha = { operacao_id: operacaoId, tipo: TIPO_HISTORICO, cron: "bloco envios", descricao: "Entregas do Mercado Livre, 90 dias", config, ativo: false, ultimo_disparo: new Date().toISOString() };
  const { error } = id ? await sb.from("agendamentos").update(linha).eq("id", id) : await sb.from("agendamentos").insert(linha);
  if (error) throw new Error(`Não consegui guardar o histórico de envios: ${error.message}`);
  return { itens: config.itens.length, novos, completo: !parou, falhas };
}

export type RecorteContas = { ids: Set<string>; nomes: string[] } | null;

/** Expedição só recebe as contas liberadas. Null: quem pergunta vê todas. */
async function recorteDaExpedicao(operacaoId: string): Promise<RecorteContas> {
  const sb = await clienteServidor();
  const ausente = (c?: string) => c === "PGRST202" || c === "42883";
  const { data: restrito, error } = await sb.rpc("acesso_so_expedicao", { p_operacao: operacaoId });
  if (error) {
    if (ausente(error.code)) return null;
    throw new Error(`Não consegui conferir seu acesso: ${error.message}`);
  }
  if (restrito !== true) return null;
  const { data, error: e2 } = await sb.rpc("contas_da_expedicao", { p_operacao: operacaoId });
  /* Sem a lista, não libera conta nenhuma. */
  if (e2 && !ausente(e2.code)) throw new Error(`Não consegui ler suas contas: ${e2.message}`);
  const contas = (e2 ? [] : (data ?? [])) as { id: string; nome: string }[];
  return { ids: new Set(contas.map((c) => c.id)), nomes: contas.map((c) => c.nome) };
}

export function aplicarRecorte(d: DadosEnvios, r: RecorteContas): DadosEnvios {
  if (!r) return d;
  const dentro = (e: EnvioMeli) => Boolean(e.contaId && r.ids.has(e.contaId));
  const visiveis = new Set([...d.envios, ...(d.enviados ?? [])].filter(dentro).map((e) => String(e.pedido)));
  return {
    ...d,
    reputacao: (d.reputacao ?? []).filter((x) => r.ids.has(x.contaId)),
    status: Object.fromEntries(Object.entries(d.status ?? {}).filter(([p]) => visiveis.has(p))),
    contas: r.nomes,
    envios: d.envios.filter(dentro),
    enviados: (d.enviados ?? []).filter(dentro),
    despachados: (d.despachados ?? []).filter(dentro),
    falhas: d.falhas.filter((f) => r.nomes.includes(f.conta)),
  };
}

/*
 * Status manual: linha própria em `agendamentos`, porque o retrato é
 * sobrescrito inteiro a cada atualização e levaria as marcações junto.
 */
const TIPO_STATUS = "status-pedidos";
type MapaStatus = NonNullable<DadosEnvios["status"]>;

async function lerStatus(operacaoId: string): Promise<{ id: string | null; mapa: MapaStatus }> {
  const { data } = await clientePrivilegiado().from("agendamentos").select("id,config").eq("operacao_id", operacaoId).eq("tipo", TIPO_STATUS).limit(1).maybeSingle();
  return { id: (data?.id as string) ?? null, mapa: (data?.config as MapaStatus) ?? {} };
}

// ponytail: lê-altera-grava o mapa inteiro; duas marcações no mesmo segundo podem perder uma. Tabela por pedido se a equipe crescer.
export async function gravarStatus(operacaoId: string, pedido: number, s: StatusManual | null, por: string | null) {
  const { id, mapa } = await lerStatus(operacaoId);
  const corte = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const novo: MapaStatus = Object.fromEntries(Object.entries(mapa).filter(([, v]) => v.em >= corte));
  if (s) novo[String(pedido)] = { s, em: new Date().toISOString(), por };
  else delete novo[String(pedido)];
  const sb = clientePrivilegiado();
  const linha = { operacao_id: operacaoId, tipo: TIPO_STATUS, cron: "manual", descricao: "Status manual dos pedidos", config: novo, ativo: false };
  const { error } = id ? await sb.from("agendamentos").update({ config: novo }).eq("id", id) : await sb.from("agendamentos").insert(linha);
  if (error) throw new Error(`Não consegui guardar o status: ${error.message}`);
  return novo[String(pedido)] ?? null;
}

/** `historico`: junta as entregas dos últimos 90 dias. Só Pedidos usa. */
export async function carregarEnvios({ historico = false } = {}): Promise<DadosEnvios> {
  const op = await operacaoPadrao();
  if (!op) return { hoje: brt(Date.now()).slice(0, 10), contas: [], envios: [], falhas: [], geradoEm: new Date().toISOString() };
  const [{ data }, { mapa: status }, hist] = await Promise.all([
    clientePrivilegiado().from("agendamentos").select("config").eq("operacao_id", op.id).eq("tipo", TIPO).limit(1).maybeSingle(),
    lerStatus(op.id),
    historico ? lerHistorico(op.id) : null,
  ]);
  const salvo = data?.config as DadosEnvios | undefined;
  const recorte = await recorteDaExpedicao(op.id);
  if (!salvo?.geradoEm) return aplicarRecorte({ ...(await atualizarEnvios(op.id)), status }, recorte);
  // O "hoje" e os dias até o limite mudam à meia-noite, mesmo sem retrato novo.
  const hoje = brt(Date.now()).slice(0, 10);
  /* Retrato antigo não traz `saiu`: o substatus guardado responde. */
  const lista = [...salvo.envios, ...(salvo.enviados ?? [])].map(semEstimado).map((e) => {
    const saiu = Boolean(e.saiu) || (e.substatus ?? "") in JA_SAIU;
    return {
      ...e,
      saiu,
      situacao: saiu ? (JA_SAIU[e.substatus ?? ""] ?? "Coletado") : e.situacao,
      dias: e.limite && !saiu ? dias(e.limite.slice(0, 10), hoje) : null,
    };
  });
  /* Retrato mais novo ganha, menos quando o histórico já fechou o pedido:
     enquanto um roda depois do outro, o mesmo pedido pode estar nos dois. */
  const fechados = new Map((hist?.h.itens ?? []).map((e) => [e.pedido, semEstimado(e)]));
  const aberto = (e: EnvioMeli) => !fechados.has(e.pedido);
  return aplicarRecorte({
    ...salvo,
    hoje,
    ...separar(lista.filter(aberto)),
    despachados: [...(salvo.despachados ?? []).filter(aberto).map(semEstimado), ...fechados.values()],
    ...(hist ? { historicoCompleto: hist.h.completo } : {}),
    status,
  }, recorte);
}

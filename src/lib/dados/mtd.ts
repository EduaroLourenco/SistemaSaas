import "server-only";
import { lerRecorte, noRecorte } from "@/lib/recorte";
import { clienteServidor } from "@/lib/supabase/servidor";
import { paginar } from "./paginar";
import { carregarExclusoes, aplicar } from "./exclusoes";
import { pesosDaSemana, primeiroDiaDoMes, ultimoDiaDoMes } from "./ratear-meta";
import { ticketMedio } from "@/lib/ticket";

/**
 * Mês até aqui: onde a meta está sendo perdida.
 *
 * ── Por que a decomposição do funil ──
 *
 * "Faltam R$ 300 mil" não diz o que fazer. As três alavancas dizem:
 *
 *   receita = visitas × conversão × ticket médio
 *
 * Fixando duas e resolvendo a terceira, sai quanto de cada uma seria
 * preciso para fechar o mês. Se a conversão necessária é 1,1% e a atual é
 * 0,9%, o problema é de página e preço; se as visitas necessárias são o
 * dobro das atuais, é de mídia e posicionamento. O mesmo gap tem causas
 * diferentes, e cada uma tem um dono diferente.
 *
 * ── Até quando conta ──
 *
 * Até o último dia COM DADO, não até hoje. Quem importa a planilha de
 * manhã tem ontem completo; quem importa uma vez por semana tem menos. Se
 * a conta fosse até hoje, o dia que ainda não foi importado entraria como
 * zero e o gap apareceria maior do que é — todo dia de manhã.
 *
 * ── Receita paga e cancelada ──
 *
 * A meta é sobre a líquida: o cancelamento já aconteceu e o dinheiro não
 * entrou. Mostrar a bruta ao lado é o que permite ver quando o gap não é
 * de venda e sim de cancelamento — um mês pode bater a meta bruta e
 * perder a líquida por inteiro.
 */

const n = (v: unknown) => (v == null ? 0 : Number(v)) || 0;
const r2 = (v: number) => Number(v.toFixed(2));

/**
 * Uma ficha do recorte. Canal de conta única é o próprio canal (`id` =
 * uuid do canal); canal com várias contas vira uma ficha por conta
 * (`id` = `conta:uuid`), para dar para olhar São Paulo e a 2ª conta do
 * Mercado Livre separadas ou juntas.
 */
export type CanalMtd = { id: string; nome: string; cor: string; canalId: string };

export type Alavanca = {
  /** O que está acontecendo no mês até aqui. */
  atual: number | null;
  /** O que precisaria ser, no mês inteiro, para fechar a meta. */
  necessario: number | null;
  /** necessario ÷ atual − 1, em %. Positivo = falta subir. */
  variacao: number | null;
};

export type DadosMtd = {
  vazio: boolean;
  ano: number;
  mes: number;
  /** Último dia com dado — é até onde tudo é contado. */
  ate: string;
  diasDecorridos: number;
  diasRestantes: number;

  canais: CanalMtd[];
  selecionados: string[];
  /**
   * Canais cuja meta entrou na conta: só os marcados por inteiro. A meta é
   * gravada por canal — marcar uma conta só do Mercado Livre e somar a
   * meta do canal faria essa conta parecer sempre abaixo do alvo.
   */
  canaisComMeta: string[];
  /** Canais marcados só em parte, cuja meta ficou de fora. */
  metaIncompleta: string[];

  /* Realizado no mês, até `ate`. */
  receitaBruta: number;
  receitaCancelada: number;
  receitaPaga: number;
  /** Receita paga só dos canais com meta: é contra ela que se mede o atraso. */
  receitaComMeta: number;
  pedidos: number;
  pedidosCancelados: number;
  visitas: number;
  conversao: number | null;
  ticket: number | null;

  /* Meta. */
  metaMes: number;
  metaAteAqui: number;
  /** metaAteAqui − receitaPaga. Positivo = está devendo. */
  gap: number;
  /** Quanto falta para fechar o mês. */
  faltaNoMes: number;
  /** Quanto cada dia restante precisaria fazer. */
  porDiaRestante: number | null;
  /** O ritmo atual projetado até o fim do mês. */
  projecao: number | null;

  /* As três alavancas, no mês inteiro. */
  visitasAlavanca: Alavanca;
  conversaoAlavanca: Alavanca;
  ticketAlavanca: Alavanca;

  /** Dias futuros que ainda podem receber redistribuição. */
  diasLivres: number;
};

export async function carregarMtd(
  ano: number,
  mes: number,
  canaisSelecionados?: string[]
): Promise<DadosMtd> {
  const sb = await clienteServidor();

  const inicio = primeiroDiaDoMes(ano, mes);
  const fimMes = ultimoDiaDoMes(ano, mes);

  const [diariasRaw, contasRaw, canaisRaw, metasRaw, metasDiariasRaw, exclusoes] =
    await Promise.all([
      paginar(() =>
        sb
          .from("vendas_diarias")
          .select(
            "data,receita,valor_cancelado,pedidos,pedidos_cancelados,visitas,canal_id,conta_canal_id"
          )
          .order("data")
      ),
      sb.from("contas_canal").select("id,canal_id,nome").limit(200),
      sb.from("canais").select("id,nome,cor_serie,ordem").order("ordem"),
      sb.from("metas").select("canal_id,receita_meta").eq("ano", ano).eq("mes", mes),
      paginar(() =>
        sb
          .from("metas_diarias")
          .select("canal_id,data,receita_meta,manual")
          .gte("data", inicio)
          .lte("data", fimMes)
      ),
      carregarExclusoes(),
    ]);

  type Diaria = {
    data: string;
    receita: string | number;
    valor_cancelado: string | number;
    pedidos: number;
    pedidos_cancelados: number;
    visitas: number;
    canal_id: string;
    conta_canal_id: string;
  };
  type Canal = { id: string; nome: string; cor_serie: number; ordem: number };

  const canalDaConta = new Map(
    ((contasRaw.data ?? []) as { id: string; canal_id: string }[]).map((c) => [
      c.id,
      c.canal_id,
    ])
  );

  const { mantidas } = aplicar(
    (diariasRaw as unknown as Diaria[]).map((d) => ({
      ...d,
      canalId: canalDaConta.get(d.conta_canal_id) ?? d.canal_id,
      contaCanalId: d.conta_canal_id,
    })),
    exclusoes
  );
  const todas = mantidas as unknown as (Diaria & { canalId: string })[];

  const canaisTodos = (canaisRaw.data ?? []) as Canal[];
  const contasTodas = (contasRaw.data ?? []) as { id: string; canal_id: string; nome: string }[];
  const contaComMovimento = new Set(todas.map((d) => d.conta_canal_id));
  const canais: CanalMtd[] = [];
  for (const c of canaisTodos) {
    const doCanal = contasTodas.filter((k) => k.canal_id === c.id);
    const comMov = doCanal.filter((k) => contaComMovimento.has(k.id));
    if (!comMov.length) continue;
    const cor = `var(--s${c.cor_serie ?? 1})`;
    if (doCanal.length > 1) {
      for (const k of comMov) {
        canais.push({ id: `conta:${k.id}`, nome: `${c.nome} — ${k.nome}`, cor, canalId: c.id });
      }
    } else {
      canais.push({ id: c.id, nome: c.nome, cor, canalId: c.id });
    }
  }

  // Sem seleção, todos: a primeira visita mostra a operação inteira, que é
  // a pergunta mais comum.
  // Link antigo com o uuid do canal inteiro vira as fichas das contas dele.
  const sel =
    canaisSelecionados?.length
      ? [...new Set(canaisSelecionados.flatMap((id) =>
          canais.some((c) => c.id === id)
            ? [id]
            : canais.filter((c) => c.canalId === id).map((c) => c.id)
        ))]
      : canais.map((c) => c.id);

  const recortes = sel.map((id) => lerRecorte(id));
  const doRecorte = todas.filter((d) =>
    recortes.some((r) => noRecorte(r, { canalId: d.canalId, contaCanalId: d.conta_canal_id }))
  );

  const idsDoCanal = new Map<string, string[]>();
  for (const c of canais) idsDoCanal.set(c.canalId, [...(idsDoCanal.get(c.canalId) ?? []), c.id]);
  const canaisComMeta = [...idsDoCanal].filter(([, ids]) => ids.every((id) => sel.includes(id))).map(([cid]) => cid);
  const metaIncompleta = [...idsDoCanal]
    .filter(([, ids]) => ids.some((id) => sel.includes(id)) && !ids.every((id) => sel.includes(id)))
    .map(([cid]) => canaisTodos.find((c) => c.id === cid)?.nome ?? "");

  if (!doRecorte.length) {
    return vazio(ano, mes, canais, sel);
  }

  const ate = doRecorte
    .map((d) => String(d.data).slice(0, 10))
    .sort()
    .slice(-1)[0];

  // O último dia com dado pode ser de outro mês — quando o mês escolhido
  // ainda não começou, ou já passou inteiro.
  const ateNoMes = ate >= inicio && ate <= fimMes ? ate : ate < inicio ? "" : fimMes;

  const doMes = doRecorte.filter((d) => {
    const dia = String(d.data).slice(0, 10);
    return dia >= inicio && dia <= (ateNoMes || inicio) && ateNoMes !== "";
  });

  /* ── Realizado ── */

  let receitaBruta = 0, receitaCancelada = 0, pedidos = 0, pedidosCancelados = 0, visitas = 0, pedidosComVisita = 0;
  for (const d of doMes) {
    receitaBruta += n(d.receita);
    receitaCancelada += n(d.valor_cancelado);
    pedidos += d.pedidos ?? 0;
    pedidosCancelados += d.pedidos_cancelados ?? 0;
    visitas += d.visitas ?? 0;
    // Só canal que informa visita: os outros inflavam a conversão.
    if (d.visitas) pedidosComVisita += Math.max(0, (d.pedidos ?? 0) - (d.pedidos_cancelados ?? 0));
  }
  const receitaPaga = receitaBruta - receitaCancelada;

  /* ── Meta ── */

  const metaPorCanal = new Map(
    ((metasRaw.data ?? []) as { canal_id: string | null; receita_meta: string | number }[])
      .filter((m) => m.canal_id && canaisComMeta.includes(m.canal_id))
      .map((m) => [m.canal_id as string, n(m.receita_meta)])
  );
  const metaMes = r2([...metaPorCanal.values()].reduce((s, v) => s + v, 0));

  type MetaDia = { canal_id: string; data: string; receita_meta: string | number; manual: boolean };
  const metasDia = (metasDiariasRaw as unknown as MetaDia[]).filter((m) =>
    canaisComMeta.includes(m.canal_id)
  );

  /*
   * Meta até aqui = meta do mês − o que os dias futuros ainda carregam.
   *
   * Somar as metas dos dias passados contava o atraso duas vezes depois de
   * redistribuir: os dias já vividos guardam a meta inflada da
   * redistribuição anterior, e os futuros recebem o atraso de novo. Sem
   * redistribuição as duas contas dão o mesmo número.
   */
  const totalDias = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const diasDecorridos = ateNoMes ? Number(ateNoMes.slice(8, 10)) : 0;

  // Por canal: quem não tem meta diária gravada entra pela proporção de
  // dias — senão "meta − futuro (zero)" daria a meta do mês inteira.
  let metaAteAqui = 0;
  if (ateNoMes) {
    for (const [canal, meta] of metaPorCanal) {
      const doCanal = metasDia.filter((m) => m.canal_id === canal);
      metaAteAqui += doCanal.length
        ? Math.max(0, meta - doCanal
            .filter((m) => String(m.data).slice(0, 10) > ateNoMes)
            .reduce((s, m) => s + n(m.receita_meta), 0))
        : (meta * diasDecorridos) / totalDias;
    }
  }
  metaAteAqui = r2(metaAteAqui);

  // O atraso se mede contra a venda dos canais que TÊM meta: a Loja
  // própria sem meta somada ao realizado escondia o atraso inteiro.
  const receitaComMeta = doMes
    .filter((d) => metaPorCanal.has(d.canalId))
    .reduce((s, d) => s + n(d.receita) - n(d.valor_cancelado), 0);

  const diasRestantes = totalDias - diasDecorridos;

  const diasLivres = new Set(
    metasDia
      .filter((m) => !m.manual && ateNoMes && String(m.data).slice(0, 10) > ateNoMes)
      .map((m) => String(m.data).slice(0, 10))
  ).size;

  const gap = r2(metaAteAqui - receitaComMeta);
  const faltaNoMes = r2(Math.max(0, metaMes - receitaComMeta));

  /* ── As três alavancas ── */

  const conversao = visitas > 0 ? r2((pedidosComVisita * 100) / visitas) : null;
  // receitaPaga já é líquida, então o divisor também precisa ser líquido:
  // dividir o que sobrou por quem cancelou junto derruba o ticket.
  const ticketBruto = ticketMedio(
    receitaBruta, receitaCancelada, pedidos, pedidosCancelados
  );
  const ticket = ticketBruto == null ? null : r2(ticketBruto);

  /*
   * O necessário é para o MÊS INTEIRO, não para o que falta.
   *
   * "Preciso de 1,4% de conversão nos próximos 12 dias" é um número que
   * ninguém consegue comparar com nada. "O mês precisa fechar em 1,1%
   * contra os 0,9% de agora" se compara com o mês passado, com a meta e
   * com o que o time sabe ser possível.
   */
  const escala = diasDecorridos > 0 ? totalDias / diasDecorridos : 0;
  const visitasProjetadas = escala > 0 ? Math.round(visitas * escala) : 0;

  const alavanca = (atual: number | null, necessario: number | null): Alavanca => ({
    atual,
    necessario,
    variacao:
      atual != null && necessario != null && atual > 0
        ? r2(((necessario - atual) / atual) * 100)
        : null,
  });

  // Visitas necessárias mantendo conversão e ticket de hoje.
  const visitasNecessarias =
    metaMes > 0 && conversao != null && conversao > 0 && ticket != null && ticket > 0
      ? Math.round(metaMes / ((conversao / 100) * ticket))
      : null;

  // Conversão necessária mantendo o ritmo de visitas e o ticket.
  const conversaoNecessaria =
    metaMes > 0 && visitasProjetadas > 0 && ticket != null && ticket > 0
      ? r2((metaMes / (visitasProjetadas * ticket)) * 100)
      : null;

  // Ticket necessário mantendo visitas e conversão.
  const pedidosProjetados =
    conversao != null ? Math.round((visitasProjetadas * conversao) / 100) : 0;
  const ticketNecessario =
    metaMes > 0 && pedidosProjetados > 0 ? r2(metaMes / pedidosProjetados) : null;

  const projecao = escala > 0 ? r2(receitaComMeta * escala) : null;

  return {
    vazio: false,
    ano,
    mes,
    ate: ateNoMes,
    diasDecorridos,
    diasRestantes,
    canais,
    selecionados: sel,
    canaisComMeta,
    metaIncompleta,
    receitaBruta: r2(receitaBruta),
    receitaCancelada: r2(receitaCancelada),
    receitaPaga: r2(receitaPaga),
    receitaComMeta: r2(receitaComMeta),
    pedidos,
    pedidosCancelados,
    visitas,
    conversao,
    ticket,
    metaMes,
    metaAteAqui,
    gap,
    faltaNoMes,
    porDiaRestante: diasRestantes > 0 ? r2(faltaNoMes / diasRestantes) : null,
    projecao,
    visitasAlavanca: alavanca(visitasProjetadas || null, visitasNecessarias),
    conversaoAlavanca: alavanca(conversao, conversaoNecessaria),
    ticketAlavanca: alavanca(ticket, ticketNecessario),
    diasLivres,
  };
}

function vazio(
  ano: number,
  mes: number,
  canais: CanalMtd[],
  sel: string[]
): DadosMtd {
  const nulo: Alavanca = { atual: null, necessario: null, variacao: null };
  return {
    vazio: true, ano, mes, ate: "", diasDecorridos: 0, diasRestantes: 0,
    canais, selecionados: sel, canaisComMeta: [], metaIncompleta: [],
    receitaBruta: 0, receitaCancelada: 0, receitaPaga: 0, receitaComMeta: 0,
    pedidos: 0, pedidosCancelados: 0, visitas: 0,
    conversao: null, ticket: null,
    metaMes: 0, metaAteAqui: 0, gap: 0, faltaNoMes: 0,
    porDiaRestante: null, projecao: null,
    visitasAlavanca: nulo, conversaoAlavanca: nulo, ticketAlavanca: nulo,
    diasLivres: 0,
  };
}

/* ── Redistribuir o que falta ──────────────────────────────────────── */

/**
 * Joga o que falta do mês nos dias que ainda não vieram.
 *
 * ── Por que não é "somar o gap aos dias restantes" ──
 *
 * Somar o gap manteria as metas antigas dos dias futuros e acrescentaria
 * a diferença, e aí a soma das metas do mês passaria da meta do mês. O
 * alvo cresceria sozinho a cada redistribuição.
 *
 * O que se faz é reabrir a conta: a meta do mês menos o que já foi
 * realizado é o que os dias restantes precisam entregar. Assim
 * `realizado + metas futuras` continua igual à meta do mês, por
 * construção, quantas vezes se redistribua.
 *
 * Dias fixados à mão no futuro são preservados e saem do bolo, como no
 * rateio normal.
 *
 * ── Quem carrega o que falta ──
 *
 * Por padrão, cada canal recupera o PRÓPRIO atraso nos próprios dias. É
 * o comportamento honesto quando não se sabe mais nada — mas ele mantém
 * um alvo impossível de pé no canal que já se sabe que não vai voltar, e
 * a operação passa o mês olhando para um número que ninguém acredita.
 *
 * Com `destinos`, o atraso vira um bolo só e vai para os canais
 * escolhidos. Os outros têm os dias futuros zerados — que é o que
 * "este canal não recupera" quer dizer em números.
 *
 * A meta do MÊS é preservada exatamente. A conta é:
 *
 *   sobra = meta do mês − realizado de todos (escolhidos ou não)
 *
 * e essa sobra se divide entre os destinos pelo peso deles. Somando
 * tudo de volta — realizado de quem ficou de fora, mais realizado dos
 * destinos, mais a sobra — dá a meta do mês, por construção.
 */
export async function redistribuirRestante(
  ano: number,
  mes: number,
  operacaoId: string,
  canaisSelecionados?: string[],
  /** Canais que absorvem o atraso de todos. Vazio = cada um com o seu. */
  destinos?: string[]
): Promise<{
  canais: number;
  dias: number;
  total: number;
  semDiasLivres: string[];
  /** Canais que tiveram os dias futuros zerados por não serem destino. */
  zerados: string[];
}> {
  const sb = await clienteServidor();
  const { ratearNoMes } = await import("./ratear-meta");

  const inicio = primeiroDiaDoMes(ano, mes);
  const fimMes = ultimoDiaDoMes(ano, mes);
  const totalDias = new Date(Date.UTC(ano, mes, 0)).getUTCDate();

  const mtd = await carregarMtd(ano, mes, canaisSelecionados);
  if (mtd.vazio || !mtd.ate) {
    throw new Error("Não há dado no mês para saber o que já foi realizado.");
  }

  const { data: metas } = await sb
    .from("metas")
    .select("canal_id,receita_meta")
    .eq("ano", ano)
    .eq("mes", mes)
    .not("canal_id", "is", null);

  const alvo = (metas ?? []).filter((m) =>
    mtd.canaisComMeta.includes(m.canal_id as string)
  );
  if (!alvo.length) {
    throw new Error("Nenhum canal selecionado tem meta neste mês.");
  }

  /* Realizado por canal, no mês até `ate`. */
  const [{ data: realizadoRaw }, { data: manuaisRaw }, { data: histRaw }] =
    await Promise.all([
      sb
        .from("vendas_diarias")
        .select("canal_id,receita,valor_cancelado")
        .gte("data", inicio)
        .lte("data", mtd.ate),
      sb
        .from("metas_diarias")
        .select("canal_id,data,receita_meta")
        .eq("manual", true)
        .gt("data", mtd.ate)
        .lte("data", fimMes),
      sb
        .from("vendas_diarias")
        .select("data,receita,valor_cancelado")
        .order("data", { ascending: false })
        .limit(600),
    ]);

  const realizadoPorCanal = new Map<string, number>();
  for (const r of realizadoRaw ?? []) {
    const c = r.canal_id as string;
    realizadoPorCanal.set(
      c,
      (realizadoPorCanal.get(c) ?? 0) + n(r.receita) - n(r.valor_cancelado)
    );
  }

  const pesos = pesosDaSemana(
    (histRaw ?? []).map((h) => ({
      data: String(h.data).slice(0, 10),
      receita: n(h.receita) - n(h.valor_cancelado),
    }))
  );

  const manuaisPorCanal = new Map<string, Map<string, number>>();
  for (const m of manuaisRaw ?? []) {
    const c = m.canal_id as string;
    if (!manuaisPorCanal.has(c)) manuaisPorCanal.set(c, new Map());
    manuaisPorCanal.get(c)!.set(String(m.data).slice(0, 10), n(m.receita_meta));
  }

  const linhas: Record<string, unknown>[] = [];
  const semDiasLivres: string[] = [];
  const zerados: string[] = [];
  let totalRedistribuido = 0;

  /*
   * Modo bolo: o atraso de todos vira um valor só e vai para os destinos.
   *
   * `destinos` é filtrado contra `alvo` de propósito. Um id que não tem
   * meta no mês não pode receber atraso — ele não tem onde guardar, e o
   * total deixaria de fechar em silêncio.
   */
  const idsAlvo = alvo.map((m) => m.canal_id as string);
  const destinosValidos = (destinos ?? []).filter((id) => idsAlvo.includes(id));
  const modoBolo = destinosValidos.length > 0;

  /** Quanto cada canal deve entregar do dia seguinte até o fim do mês. */
  const restantePorCanal = new Map<string, number>();

  if (modoBolo) {
    const metaTotal = alvo.reduce((acc, m) => acc + n(m.receita_meta), 0);
    const realizadoTotal = idsAlvo.reduce(
      (acc, id) => acc + (realizadoPorCanal.get(id) ?? 0),
      0
    );
    // A sobra pode ser negativa quando o mês já passou da meta. Aí não há
    // o que redistribuir, e os destinos ficam com zero em vez de com um
    // alvo negativo.
    const sobra = Math.max(0, metaTotal - realizadoTotal);

    const pesos = destinosValidos.map((id) => ({
      canalId: id,
      peso: realizadoPorCanal.get(id) ?? 0,
    }));
    const { ratearPorPeso } = await import("./ratear-meta");
    for (const f of ratearPorPeso(sobra, pesos)) {
      restantePorCanal.set(f.canalId, f.valor);
    }
    for (const id of idsAlvo) {
      if (!restantePorCanal.has(id)) {
        restantePorCanal.set(id, 0);
        zerados.push(id);
      }
    }
  } else {
    for (const m of alvo) {
      const id = m.canal_id as string;
      restantePorCanal.set(
        id,
        Math.max(0, n(m.receita_meta) - (realizadoPorCanal.get(id) ?? 0))
      );
    }
  }

  for (const m of alvo) {
    const canalId = m.canal_id as string;
    const restante = restantePorCanal.get(canalId) ?? 0;
    totalRedistribuido += restante;

    const fixados = manuaisPorCanal.get(canalId) ?? new Map();
    const futuros = Array.from({ length: totalDias }, (_, i) => {
      const data = `${ano}-${String(mes).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`;
      return { data, dow: new Date(`${data}T00:00:00Z`).getUTCDay() };
    }).filter((d) => d.data > mtd.ate);

    if (!futuros.length) {
      semDiasLivres.push(canalId);
      continue;
    }

    const rateio = ratearNoMes(
      restante,
      futuros.map((d) => ({
        data: d.data,
        peso: pesos[d.dow] ?? 1,
        manual: fixados.has(d.data),
        valor: fixados.get(d.data),
      }))
    );

    for (const d of rateio.dias) {
      linhas.push({
        operacao_id: operacaoId,
        canal_id: canalId,
        data: d.data,
        receita_meta: d.valor,
        manual: d.manual,
        atualizado_em: new Date().toISOString(),
      });
    }
  }

  for (let i = 0; i < linhas.length; i += 400) {
    const { error } = await sb
      .from("metas_diarias")
      .upsert(linhas.slice(i, i + 400), {
        onConflict: "operacao_id,canal_id,data",
      });
    if (error) throw new Error(`Falha ao redistribuir: ${error.message}`);
  }

  /*
   * No modo bolo a meta MENSAL de cada canal também muda: quem não é
   * destino passa a valer o que já realizou, e quem é destino passa a
   * valer o que realizou mais a fatia da sobra. Sem isso, a meta do mês
   * do canal continuaria dizendo um número que a soma dos dias dele já
   * não entrega — e as duas telas discordariam sobre o mesmo canal.
   */
  if (modoBolo) {
    const linhasMes = idsAlvo.map((id) => ({
      operacao_id: operacaoId,
      canal_id: id,
      ano,
      mes,
      receita_meta: r2(
        (realizadoPorCanal.get(id) ?? 0) + (restantePorCanal.get(id) ?? 0)
      ),
      origem: "manual",
      atualizado_em: new Date().toISOString(),
    }));
    const { error } = await sb
      .from("metas")
      .upsert(linhasMes, { onConflict: "operacao_id,canal_id,ano,mes" });
    if (error) throw new Error(`Falha ao mover a meta do mês: ${error.message}`);
  }

  return {
    canais: alvo.length,
    dias: linhas.length,
    total: r2(totalRedistribuido),
    semDiasLivres,
    zerados,
  };
}

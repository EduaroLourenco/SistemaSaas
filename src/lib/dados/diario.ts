import "server-only";
import { clienteServidor } from "@/lib/supabase/servidor";
import { paginar } from "./paginar";
import { carregarExclusoes, aplicar, type Exclusao } from "./exclusoes";
import type { DiaPeriodo, Periodo, PeriodoId } from "@/mock/diario";
import { lerRecorte, opcoesRecorte, type GrupoRecorte } from "@/lib/recorte";
import { carregarContasRecorte } from "./contas-recorte";

/**
 * Comparativo diário, lido do banco.
 *
 * A tela compara períodos dia a dia: dia 1 de um mês contra dia 1 do
 * outro. Por isso cada período vira uma lista indexada por posição, não
 * por data — é o que permite sobrepor as curvas.
 *
 * Os períodos são ancorados na ÚLTIMA DATA COM MOVIMENTO, e não em hoje.
 * A operação alimenta os dados com atraso; ancorar em hoje faria "ontem"
 * cair num dia ainda não preenchido e a tela abriria zerada, parecendo
 * que a operação parou.
 */

export type DadosDiario = {
  periodos: Periodo[];
  /** Todos os dias com dado, para o calendário montar qualquer recorte. */
  dias: DiaPeriodo[];
  primeiraData: string | null;
  ultimaData: string | null;
  vazio: boolean;
  /** Canais, para o painel de exclusões. */
  canais: { id: string; nome: string }[];
  /** Opções do filtro: canais e, onde há mais de uma, suas contas. */
  opcoes: GrupoRecorte[];
  exclusoes: Exclusao[];
  removidas: number;
};

export type Canal = { id: string; nome: string };

type Linha = {
  data: string;
  receita: string;
  pedidos: number;
  visitas: number;
  investimento_ads: string;
  valor_cancelado: string;
  pedidos_cancelados: number;
};

const n = (v: unknown) => (v == null ? 0 : Number(v)) || 0;

/** Sem fuso: as datas do banco são dias civis, não instantes. */
function dia(iso: string, passo: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + passo);
  return d.toISOString().slice(0, 10);
}

function primeiroDoMes(iso: string, mesesAtras = 0): string {
  const [a, m] = iso.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 - mesesAtras, 1));
  return d.toISOString().slice(0, 10);
}

function ultimoDoMes(iso: string): string {
  const [a, m] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

const br = (iso: string) => iso.split("-").reverse().join("/");

/**
 * @param canalId Filtra por canal. Sem ele, soma todos.
 *
 * O filtro roda no banco e não na tela: filtrar depois obrigaria a trazer
 * todo o histórico de todos os canais para descartar quase tudo, e a
 * consulta cresce com a operação enquanto a resposta não.
 */
export async function carregarDiario(canalId?: string): Promise<DadosDiario> {
  const sb = await clienteServidor();

  // As opções vêm sempre, mesmo com filtro ativo: senão, ao escolher um
  // canal a lista encolheria para ele só e não haveria como voltar.
  const contas = await carregarContasRecorte();
  const opcoes = opcoesRecorte(contas);
  const canais = [
    ...new Map(contas.map((c) => [c.canalId, { id: c.canalId, nome: c.canalNome }])).values(),
  ].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const recorte = lerRecorte(canalId);

  const [data, exclusoes] = await Promise.all([
    paginar(() => {
      let q = sb
        .from("vendas_diarias")
        // canal_id entra na projeção porque a exclusão pergunta por canal,
        // não por conta.
        .select(
          "data,receita,pedidos,visitas,investimento_ads,valor_cancelado,pedidos_cancelados,canal_id,conta_canal_id"
        )
        .order("data", { ascending: true });
      if (recorte.varios) {
        // Só uuid entra no filtro em texto; o resto da URL não vira consulta.
        const ids = (v: (string | undefined)[]) => v.filter((x) => x && /^[0-9a-f-]{36}$/i.test(x)).join(",");
        const porCanal = ids(recorte.varios.map((r) => r.canalId));
        const porConta = ids(recorte.varios.map((r) => r.contaCanalId));
        const partes = [porCanal && `canal_id.in.(${porCanal})`, porConta && `conta_canal_id.in.(${porConta})`].filter(Boolean);
        if (partes.length) q = q.or(partes.join(","));
      } else if (recorte.contaCanalId) q = q.eq("conta_canal_id", recorte.contaCanalId);
      else if (recorte.canalId) q = q.eq("canal_id", recorte.canalId);
      return q;
    }),
    carregarExclusoes(),
  ]);

  const { mantidas, removidas } = aplicar(
    (data as unknown as (Linha & { canal_id: string; conta_canal_id: string })[]).map((l) => ({
      ...l,
      canalId: l.canal_id,
      contaCanalId: l.conta_canal_id,
    })),
    exclusoes
  );
  const linhas = mantidas as unknown as Linha[];
  if (!linhas.length)
    return { periodos: [], dias: [], primeiraData: null, ultimaData: null, vazio: true, canais, opcoes, exclusoes, removidas };

  /* Soma os canais de um mesmo dia: a tela é a operação inteira. */
  const porDia = new Map<string, DiaPeriodo>();
  for (const l of linhas) {
    const d = porDia.get(l.data) ?? {
      dia: 0,
      receita: 0,
      pedidos: 0,
      visitas: 0,
      ads: 0,
      cancelado: 0,
      pedidosCancelados: 0,
    };
    d.receita += n(l.receita);
    d.pedidos += l.pedidos;
    d.visitas += l.visitas;
    // Conversão só com pedido de conta que tem visita (loja própria e
    // marketplaces sem API não informam visita).
    if (l.visitas > 0) d.pedidosComVisita = (d.pedidosComVisita ?? 0) + Math.max(0, l.pedidos - l.pedidos_cancelados);
    d.ads += n(l.investimento_ads);
    d.cancelado += n(l.valor_cancelado);
    d.pedidosCancelados += l.pedidos_cancelados;
    porDia.set(l.data, d);
  }

  const datas = [...porDia.keys()].sort();
  const fim = datas[datas.length - 1];

  /**
   * Monta a série de um intervalo, incluindo os dias sem linha como zero.
   * O buraco precisa aparecer: uma curva que pula do dia 3 para o 9 sugere
   * continuidade que não houve.
   */
  const faixa = (de: string, ate: string): DiaPeriodo[] => {
    const out: DiaPeriodo[] = [];
    let cursor = de;
    let i = 1;
    while (cursor <= ate) {
      const achado = porDia.get(cursor);
      out.push(
        achado
          ? { ...achado, dia: i, data: cursor }
          : {
              dia: i,
              data: cursor,
              receita: 0,
              pedidos: 0,
              visitas: 0,
              ads: 0,
              cancelado: 0,
              pedidosCancelados: 0,
            }
      );
      cursor = dia(cursor, 1);
      i += 1;
    }
    return out;
  };

  const mesAtualInicio = primeiroDoMes(fim);
  const mesAnteriorInicio = primeiroDoMes(fim, 1);
  const anoPassadoInicio = primeiroDoMes(fim, 12);

  const montar = (
    id: PeriodoId,
    rotulo: string,
    de: string,
    ate: string
  ): Periodo => ({
    id,
    rotulo,
    intervalo: de === ate ? br(de) : `${br(de)} — ${br(ate)}`,
    dias: faixa(de, ate),
  });

  const periodos: Periodo[] = [
    montar("hoje", "Último dia", fim, fim),
    montar("ontem", "Dia anterior", dia(fim, -1), dia(fim, -1)),
    montar("d7", "7 dias", dia(fim, -6), fim),
    montar("mesAtual", "Mês atual", mesAtualInicio, fim),
    montar(
      "mesAnterior",
      "Mês anterior",
      mesAnteriorInicio,
      ultimoDoMes(mesAnteriorInicio)
    ),
    montar(
      "mesAnoPassado",
      "Mesmo mês, ano passado",
      anoPassadoInicio,
      ultimoDoMes(anoPassadoInicio)
    ),
  ];

  /*
   * Todos os dias vão junto, e não só os dos seis períodos prontos.
   *
   * O calendário monta o recorte no navegador a partir daqui: sem isso,
   * cada mudança de data exigiria uma ida ao servidor, e a comparação de
   * quatro colunas viraria quatro consultas.
   */
  const inicio = [...porDia.keys()].sort()[0] ?? fim;
  const todosOsDias = faixa(inicio, fim);

  return {
    periodos, dias: todosOsDias, primeiraData: inicio,
    ultimaData: fim, vazio: false, canais, opcoes, exclusoes, removidas,
  };
}

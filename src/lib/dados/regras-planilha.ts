import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { lerChaves, type ChavesPlanilha, type RegraPreco } from "@/lib/planilhas/motor-promocoes";

/**
 * As chaves do Processar planilha, por empresa.
 *
 * Moram em `robo_promocoes.parametros.planilha` (db/52): é a mesma linha de
 * regras da empresa, e não pede migração.
 */
export type RegrasPlanilha = {
  modo: RegraPreco["modo"];
  margemMinima: number;
  chaves: ChavesPlanilha;
  /**
   * A chave da tabela (piso ou alvo), separada da da margem em 04/12/2026.
   * Ausente = a empresa nunca salvou depois disso: a tela usa a chave antiga
   * (`operacoes.promo_usar_como_piso`), que é o que valia para as duas.
   */
  tabelaComoPiso?: boolean;
};

export function lerRegrasPlanilha(v: unknown): RegrasPlanilha {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const m = Number(o.margemMinima ?? 8);
  return {
    modo: o.modo === "margem" || o.modo === "maior" ? o.modo : "tabela",
    margemMinima: Number.isFinite(m) ? Math.min(60, Math.max(0, m)) : 8,
    chaves: lerChaves(o.chaves),
    ...(typeof o.tabelaComoPiso === "boolean" ? { tabelaComoPiso: o.tabelaComoPiso } : {}),
  };
}

/** Nulo quando a empresa nunca salvou (ou a tabela não existe): vale o padrão da tela. */
export async function carregarRegrasPlanilha(sb: SupabaseClient, operacaoId: string): Promise<RegrasPlanilha | null> {
  const { data, error } = await sb.from("robo_promocoes").select("parametros").eq("operacao_id", operacaoId).maybeSingle();
  const salvo = error ? null : (data?.parametros as Record<string, unknown> | undefined)?.planilha;
  return salvo ? lerRegrasPlanilha(salvo) : null;
}

/** Devolve a mensagem de erro, ou nulo. */
export async function gravarRegrasPlanilha(sb: SupabaseClient, operacaoId: string, r: RegrasPlanilha): Promise<string | null> {
  const { data, error } = await sb.from("robo_promocoes").select("parametros").eq("operacao_id", operacaoId).maybeSingle();
  if (error) return "Não consegui ler as regras da empresa. Confira a migração db/52_promocoes_sugeridas.sql.";
  const parametros = { ...((data?.parametros as object | undefined) ?? {}), planilha: r };
  const { error: e2 } = await sb.from("robo_promocoes").upsert({ operacao_id: operacaoId, parametros, atualizado_em: new Date().toISOString() });
  return e2 ? "As chaves não foram salvas. Confira seu acesso e tente novamente." : null;
}

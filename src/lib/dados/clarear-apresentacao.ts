import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clarear, codigosDe } from "@/lib/apresentacoes/clareza";
import type { Manifesto } from "@/lib/apresentacoes/contrato";

/** Sem os nomes a edição ainda abre, só com o SKU. */
export async function clarearApresentacao(sb: SupabaseClient, m: Manifesto): Promise<Manifesto> {
 const skus = codigosDe(m);
 const nomes = new Map<string, string>();
 // Anúncio primeiro, cadastro depois: o nome do cadastro vale mais.
 for (const [tabela, coluna] of [["anuncios", "sku_canal"], ["produtos", "sku"]] as const) {
  for (let i = 0; i < skus.length; i += 100) {
   const r = await sb.from(tabela).select(coluna + ",titulo").eq("operacao_id", m.operationId).in(coluna, skus.slice(i, i + 100)).limit(1000);
   for (const x of (r.data ?? []) as unknown as Record<string, string | null>[])
    if (x[coluna] && x.titulo?.trim()) nomes.set(x[coluna]!.trim().toUpperCase(), x.titulo.trim());
  }
 }
 return clarear(m, nomes);
}

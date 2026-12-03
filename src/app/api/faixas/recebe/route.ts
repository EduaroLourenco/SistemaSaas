import { NextResponse } from "next/server";
import { clienteServidor } from "@/lib/supabase/servidor";
import { operacaoPadrao } from "@/lib/dados/operacao";
import { recebeNoMeli } from "@/lib/meli/recebe";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET ?mlb=MLB1&precos=16.89,17.59 — tarifa, envio e recebe do canal em cada preço.
 * A conta sai do anúncio gravado na empresa da sessão, nunca do endereço.
 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const mlb = (u.searchParams.get("mlb") ?? "").trim().toUpperCase();
  const precos = (u.searchParams.get("precos") ?? "").split(",").map(Number);
  if (!/^MLB\d+$/.test(mlb) || !precos.length || precos.length > 30 || !precos.every((p) => Number.isFinite(p) && p > 0)) {
    return NextResponse.json({ erro: "Informe o anúncio e os preços." }, { status: 400 });
  }
  try {
    const op = await operacaoPadrao();
    if (!op) return NextResponse.json({ erro: "Escolha uma empresa." }, { status: 409 });
    const sb = await clienteServidor();
    const { data: a } = await sb.from("anuncios").select("conta_canal_id").eq("operacao_id", op.id).eq("codigo_externo", mlb).maybeSingle();
    if (!a?.conta_canal_id) return NextResponse.json({ erro: "Anúncio sem conta nesta empresa." }, { status: 404 });
    return NextResponse.json(await recebeNoMeli(a.conta_canal_id, mlb, precos, u.searchParams.get("so") === "envio"), { headers: { "cache-control": "private, max-age=300" } });
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : "Falha na consulta." }, { status: 502 });
  }
}

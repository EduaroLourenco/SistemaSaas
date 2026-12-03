import { NextRequest, NextResponse } from "next/server";
import { carregarTabelaPromocao, editarPrecoMinimo } from "@/lib/dados/sugestoes";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Preço mínimo e custo (30 dias) de cada SKU ativo, para ver e editar. */
export async function GET() {
  try {
    return NextResponse.json(await carregarTabelaPromocao());
  } catch (e) {
    console.error("[tabela-promocao]", e);
    return NextResponse.json({ erro: "não consegui abrir a tabela" }, { status: 500 });
  }
}

type Edicao = { sku: string; tipo: "classico" | "premium"; preco: number | null };
const valida = (e: Edicao) =>
  e != null && typeof e.sku === "string" && e.sku.trim().length > 0 && e.sku.length <= 100 &&
  (e.tipo === "classico" || e.tipo === "premium") &&
  (e.preco === null || (typeof e.preco === "number" && e.preco >= 0.01 && e.preco <= 1_000_000));

/** Preços digitados. Custo e margem mínima vão por /api/custos. */
export async function POST(req: NextRequest) {
  const corpo = (await req.json().catch(() => null)) as { precos?: Edicao[] } | null;
  const precos = corpo?.precos;
  if (!Array.isArray(precos) || !precos.length || precos.length > 2000 || !precos.every(valida)) {
    return NextResponse.json({ erro: "Há preço inválido: use um valor maior que zero, ou deixe vazio." }, { status: 400 });
  }
  const r = await editarPrecoMinimo(precos);
  return NextResponse.json(r, { status: r.erro ? 400 : 200 });
}

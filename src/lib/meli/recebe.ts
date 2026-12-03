import { meliGet, vendedor, type Conta } from "./cliente";

/**
 * O "Você recebe" da Central do Mercado Livre, com os números do próprio canal:
 * a tarifa de `listing_prices` e o custo de envio de `shipping_options/free`,
 * os dois no preço pedido. Conferido em 02/12/2026 com o print da Central:
 * 16,89 − 1,94 − 5,65 = 9,30.
 *
 * ponytail: tarifa cheia do anúncio. A redução de uma campanha não vem nessa
 * rota; nela o "Você recebe" é o que a Central mostra na oferta.
 */
export type RecebeMeli = { preco: number; tarifa: number; pct: number | null; envio: number; recebe: number };

const r2 = (v: number) => Math.round((v + 1e-9) * 100) / 100;

/** Os degraus de preço do envio. Dentro de um degrau o custo não muda. */
const DEGRAUS = [19, 49, 79, 100, 120, 150, 200];
const degrau = (p: number) => (p < 19 ? `=${p}` : String(DEGRAUS.filter((d) => p >= d).length));

export async function recebeNoMeli(
  conta: Conta,
  mlb: string,
  precos: number[],
  /** Só o envio: a tabela por faixa tem a própria comissão, e cada tarifa é uma chamada. */
  soEnvio = false
): Promise<{ tipo: string; entrega: "meli" | "propria"; valores: RecebeMeli[] }> {
  const it = await meliGet<{
    category_id: string;
    listing_type_id: string;
    shipping?: { mode?: string; logistic_type?: string };
  }>(`/items/${mlb}?attributes=category_id,listing_type_id,shipping`, conta);
  const { mode, logistic_type: logistica } = it.shipping ?? {};
  // No envio próprio e no Flex o frete é do vendedor; o canal cobra só a tarifa (e a fixa, se houver).
  const propria = mode !== "me2" || logistica === "self_service";
  const eu = propria ? null : await vendedor(conta);

  const envios = new Map<string, number>();
  const valores: RecebeMeli[] = [];
  for (const preco of precos) {
    const q = new URLSearchParams({ price: preco.toFixed(2), listing_type_id: it.listing_type_id, category_id: it.category_id });
    if (mode) q.set("shipping_mode", mode);
    if (logistica) q.set("logistic_type", logistica);
    const t = soEnvio ? { sale_fee_amount: 0 } as { sale_fee_amount: number; sale_fee_details?: { percentage_fee?: number } } : await meliGet<{ sale_fee_amount?: number; sale_fee_details?: { percentage_fee?: number } }>(`/sites/MLB/listing_prices?${q}`, conta);
    if (typeof t.sale_fee_amount !== "number") throw new Error("O Mercado Livre não devolveu a tarifa deste anúncio.");

    let envio = 0;
    if (eu) {
      const k = degrau(preco);
      const lido = envios.get(k);
      if (lido != null) envio = lido;
      else {
        const f = await meliGet<{ coverage?: { all_country?: { list_cost?: number } } }>(
          `/users/${eu.id}/shipping_options/free?${new URLSearchParams({ item_id: mlb, item_price: preco.toFixed(2), verbose: "true" })}`,
          conta
        );
        const c = f.coverage?.all_country?.list_cost;
        // Zero aqui é "não cotou", não envio de graça.
        if (typeof c !== "number" || c <= 0) throw new Error("O Mercado Livre não devolveu o custo de envio deste anúncio.");
        envio = c;
        envios.set(k, c);
      }
    }
    valores.push({ preco, tarifa: r2(t.sale_fee_amount), pct: t.sale_fee_details?.percentage_fee ?? null, envio, recebe: r2(preco - t.sale_fee_amount - envio) });
  }
  return { tipo: it.listing_type_id === "gold_pro" ? "Premium" : "Clássico", entrega: propria ? "propria" : "meli", valores };
}

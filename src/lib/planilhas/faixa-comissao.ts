/**
 * De um preço final do Meli (e, se houver, do "Você recebe" da Central de
 * Promoções) para a faixa de comissão da Fórmula base.
 *
 * A comissão efetiva sai de `(preço − recebe) / preço`: no print da Central
 * de 23/11 (PA51667) as três ofertas fecham em 10,5% cheios menos a redução,
 * sem frete, porque o envio era próprio. Com envio do Meli o recebe da Central
 * também desconta o custo de envio, em qualquer preço: sem tirá-lo da conta, um
 * item de R$ 16,89 que paga 11,5% aparece como 45%. Por isso `envio`.
 */

/**
 * A faixa da Fórmula base que vale para uma comissão efetiva.
 * Mesma regra do motor de promoções: arredonda para cima ao inteiro e soma
 * meio ponto (3,5% → 4,5%; 9,42% → 10,5%), nunca abaixo da mínima.
 */
export function faixaDaComissao(efetiva: number, minima = 0.045): number {
  const pts = Math.ceil(efetiva * 100 - 1e-9) + 0.5;
  return Math.max(Math.round(pts * 10) / 1000, minima);
}

const r2 = (v: number) => Math.round((v + 1e-9) * 100) / 100;

/** O que sobra nesta faixa, já sem comissão e sem envio ou taxa por unidade. */
export const recebeNaFaixa = (preco: number, faixa: number, envio = 0) => r2(preco - r2(preco * faixa) - envio);

export type Leitura = {
  /** Comissão efetiva, em fração. Nula quando só há preço (vale a cheia). */
  efetiva: number | null;
  faixa: number;
  tabela: number | null;
  minimo: number | null;
  dentro: boolean | null;
  recebe: number;
};

/**
 * Lê uma oferta contra a linha da tabela de um produto.
 * `cheia` é a alíquota do anúncio, usada só quando o recebe não vem.
 */
export function lerOferta(
  linha: Record<number, number>,
  preco: number,
  recebe: number | null,
  cheia: number,
  tolerancia = 0.05,
  envio = 0
): Leitura {
  const efetiva = recebe != null && recebe + envio < preco ? (preco - recebe - envio) / preco : null;
  // O recebe vem em centavos: o arredondamento não pode empurrar para a faixa de cima.
  const faixa =
    efetiva == null || Math.abs(efetiva - cheia) * preco < 0.015 ? cheia : faixaDaComissao(efetiva - 0.01 / preco);
  const tabela = linha[Math.round(faixa * 1000) / 1000] ?? null;
  const minimo = tabela == null ? null : Math.round(tabela * (1 - tolerancia) * 100) / 100;
  return {
    efetiva,
    faixa,
    tabela,
    minimo,
    dentro: minimo == null ? null : preco >= minimo - 0.01,
    recebe: recebe ?? recebeNaFaixa(preco, cheia, envio),
  };
}

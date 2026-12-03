/**
 * Custo de envio do Mercado Livre por peso e preço, em envios do próprio canal
 * (Coleta, Agência, Places e Full).
 *
 * Valores de 24/08/2026. A página oficial não abre sem login; a tabela veio de
 * dois guias idênticos nas 240 células (vendedorlucrativo.com.br e
 * nacao.digital) e foi conferida contra os pedidos das três empresas em
 * 02/12/2026 (scripts/testar-frete-meli.mjs guarda os casos).
 *
 * Não vale para Flex nem para transportadora própria.
 * ponytail: livros, supermercado e ração têm tabela própria; nelas manda o que
 * os pedidos do SKU mostram, e só na falta deles esta tabela estima.
 */

const TETO_PRECO = [19, 49, 79, 100, 120, 150, 200, Infinity];
const PESOS = [0.3, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 125, 150, Infinity];

const VERDE = `
5.65 6.85 8.15 12.95 14.95 16.95 19.05 21.65
5.95 6.95 8.25 13.85 16.15 18.15 20.45 23.25
6.05 7.15 8.45 14.45 16.85 19.05 21.35 24.45
6.15 7.35 8.65 14.75 17.15 19.45 21.75 25.45
6.25 7.45 8.75 15.05 17.65 19.85 22.25 25.55
6.35 8.65 9.15 16.45 19.15 21.65 24.35 27.05
6.45 8.75 9.75 17.85 20.75 23.35 26.35 29.25
6.55 8.85 10.25 19.75 22.85 26.05 29.25 32.45
6.65 8.95 10.35 25.95 29.15 33.35 36.45 40.85
6.75 9.05 10.45 27.55 31.65 36.75 40.85 45.25
6.85 9.25 10.55 29.45 34.35 39.25 44.15 49.35
6.95 9.35 10.65 30.25 35.25 40.35 45.35 50.75
7.05 9.45 10.85 38.25 45.05 51.95 58.75 65.85
7.05 9.65 11.05 41.65 48.55 55.45 62.35 69.35
7.15 10.05 11.45 42.55 49.75 56.85 63.85 70.95
7.25 10.25 11.65 45.55 52.95 60.55 68.15 75.65
7.35 10.45 11.85 48.95 56.55 64.05 71.35 79.35
7.45 10.65 12.05 55.15 64.35 73.55 82.75 91.95
7.65 11.05 12.25 64.55 75.75 85.45 96.25 106.85
7.75 11.25 12.45 66.45 76.05 86.25 97.15 107.85
7.85 11.45 12.65 68.35 79.65 89.75 100.05 107.95
7.95 11.65 12.85 70.95 81.85 92.85 103.45 111.65
8.05 11.85 13.05 75.55 87.25 99.05 110.25 119.05
8.15 12.05 13.25 80.95 93.75 105.95 118.05 127.45
8.25 12.25 13.45 84.65 97.95 110.75 123.35 133.15
8.35 12.45 13.65 94.05 108.35 122.95 136.95 147.85
8.45 12.65 13.85 107.45 124.85 140.45 156.45 168.85
8.55 12.85 14.05 120.15 138.95 156.95 174.85 188.85
8.65 12.85 14.25 127.45 147.05 166.55 185.55 200.35
8.75 12.85 14.45 167.05 193.35 218.45 243.45 262.85`
  .trim()
  .split("\n")
  .map((l) => l.split(" ").map(Number));

export type Reputacao = "verde" | "amarela" | "vermelha";
/** Verde é a referência; as outras tabelas são estes múltiplos exatos dela. */
const FATOR: Record<Reputacao, [abaixo79: number, acima79: number]> = {
  verde: [1, 1],
  amarela: [8 / 7, 1.2],
  vermelha: [10 / 7, 2],
};

const r2 = (v: number) => Math.round((v + 1e-9) * 100) / 100;

export function reputacaoDoNivel(nivel: string | null | undefined): Reputacao {
  if (nivel?.startsWith("3")) return "amarela";
  return nivel?.startsWith("1") || nivel?.startsWith("2") ? "vermelha" : "verde";
}

/** Linha da tabela para um peso cobrado (o maior entre o real e o cúbico). */
export const linhaDoPeso = (kg: number) => PESOS.findIndex((p) => kg <= p);

/** "4 a 5 kg", para a tela dizer qual peso o canal está cobrando. */
export function rotuloDaLinha(linha: number): string {
  const t = (v: number) => v.toLocaleString("pt-BR");
  if (linha === 0) return `até ${t(PESOS[0])} kg`;
  return PESOS[linha] === Infinity ? "mais de 150 kg" : `${t(PESOS[linha - 1])} a ${t(PESOS[linha])} kg`;
}

/** Custo de envio do vendedor. Abaixo de R$ 19 nunca passa da metade do preço. */
export function freteMeli(preco: number, linha: number, reputacao: Reputacao = "verde"): number {
  const col = TETO_PRECO.findIndex((t) => preco < t);
  const v = r2(VERDE[linha][col] * FATOR[reputacao][preco < 79 ? 0 : 1]);
  return preco < 19 ? Math.min(v, r2(preco / 2)) : v;
}

/**
 * O peso que o canal cobra de um produto, lido dos próprios pedidos: a linha
 * que explica o frete pago ao preço vendido. É melhor que o peso do cadastro,
 * que não conhece a cubagem. Nulo quando nenhuma linha explica.
 */
export function linhaDosPedidos(vendas: { preco: number; frete: number }[]): number | null {
  const votos = new Map<number, number>();
  for (const { preco, frete } of vendas) {
    // No teto de metade do preço, qualquer linha explica: não informa o peso.
    if (preco < 19 && frete >= preco / 2 - 0.02) continue;
    for (const rep of ["verde", "amarela", "vermelha"] as const) {
      const linhas = PESOS.map((_, i) => i).filter((i) => Math.abs(freteMeli(preco, i, rep) - frete) < 0.015);
      if (!linhas.length) continue;
      // Duas linhas com o mesmo valor: o voto divide, outra venda desempata.
      for (const i of linhas) votos.set(i, (votos.get(i) ?? 0) + 1 / linhas.length);
      break;
    }
  }
  let melhor: number | null = null;
  for (const [i, v] of votos) if (melhor == null || v > votos.get(melhor)!) melhor = i;
  return melhor;
}

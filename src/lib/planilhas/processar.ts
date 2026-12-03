/* eslint-disable */
import ExcelJS from "exceljs";
import { precoPiso, precoComExtra, toleranciaDoCaso, processItem, norm, FormulaBaseData } from "./motor-promocoes";
import { surgicallyEditExcel } from "./editor-xlsx";
import { ReportItem } from "./relatorio-gerencial";

/**
 * Processamento de uma planilha da Central de Promoções.
 *
 * Portado de `src/app/api/processar/route.ts` do projeto anterior. O laço de
 * decisão é o MESMO, item por item: detecta a aba e a linha de cabeçalho,
 * descobre os rótulos de ação pela validação de dados da célula, chama
 * `processItem` e monta a lista de células a reescrever.
 *
 * Duas diferenças, ambas deliberadas:
 *   · a Fórmula base vem por parâmetro, não de um arquivo fixo em disco;
 *   · não grava no banco aqui — quem persiste é a rota, que sabe em qual
 *     operação está. Assim esta função continua pura e testável.
 */

function getColLetter(colIdx: number): string {
  let letter = "";
  let temp = colIdx;
  while (temp > 0) {
    const remainder = (temp - 1) % 26;
    letter = String.fromCharCode(65 + remainder) + letter;
    temp = Math.floor((temp - remainder) / 26);
  }
  return letter;
}

function extractText(val: any): string {
  if (val == null) return "";
  if (typeof val === "object") {
    if (val.richText) return val.richText.map((t: any) => t.text).join("");
    if (val.text) return val.text;
    if (val.result) return String(val.result);
    return JSON.stringify(val);
  }
  return String(val);
}

/**
 * Acha a coluna cujo cabeçalho casa.
 *
 * `exatos` casa o rótulo inteiro e tem prioridade; `contem` é o plano B,
 * por substring. As duas listas são separadas de propósito: com uma lista
 * só aceitando substring, o termo "ação" escolhia "Avaliação do desconto"
 * — que é uma FÓRMULA — em vez de "O que você quer fazer com este
 * anúncio?", e nas campanhas sem redução de tarifa a decisão ia parar na
 * coluna errada.
 *
 * Fora da função de processar porque serve a dois usos: localizar a
 * coluna e pontuar qual linha é o cabeçalho.
 */
function localizar(
  linha: unknown[],
  exatos: string[],
  contem: string[] = []
): number {
  const norm = (v: unknown) => extractText(v).toLowerCase().trim();

  const exato = linha.findIndex((v) => exatos.includes(norm(v)));
  if (exato !== -1) return exato;

  if (!contem.length) return -1;
  return linha.findIndex((v) => contem.some((termo) => norm(v).includes(termo)));
}

/**
 * Cenários de revisão. Um item pode carregar mais de um.
 *
 *  tabela_acima_ml       o preço de tabela é maior que o que o canal propôs
 *  tabela_acima_original o preço de tabela é maior que o preço já publicado
 *  quase                 recusado por pouco — diferença de até R$ 100
 *  folga                 aprovado, e ainda haveria espaço para descontar mais
 */
export type Tag =
  | "tabela_acima_ml"
  /** Campanha nossa: o preço da planilha foi trocado pelo mais próximo da tabela. */
  | "ajustado_tabela"
  | "tabela_acima_original"
  | "quase"
  | "folga"
  /** Oferta já fechada com o canal: analisada, mas não escrita. */
  | "participando"
  /** A célula de ação não oferece escolha: não há o que escrever nela. */
  | "sem_acao_disponivel";

/**
 * Estados em que a oferta JÁ ESTÁ FECHADA com o canal.
 *
 * Regra do Eduardo (16/09): só se altera a linha que ainda está em aberto —
 * aquela cuja coluna de ação oferece "Participar" ou "Aplicar proposta".
 * Anúncio que já consta como aceito ou negociado não é tocado.
 *
 * Por que isso importa: reescrever a ação ou o preço de uma oferta já
 * aceita troca um acordo que está no ar, e no preço em que foi aprovado,
 * por outro que ainda precisaria passar pelo canal. O anúncio sai da
 * campanha enquanto isso, e ninguém percebe até a venda cair.
 *
 * A lista é de TERMOS, comparados sem acento e sem caixa, por conter —
 * o canal escreve "Participando", "Aceita", "Oferta aceita", "Negociado
 * com o vendedor", e a exportação muda o rótulo de tempos em tempos. Casar
 * por igualdade exata deixaria passar a variação seguinte.
 */
const STATUS_FECHADO = [
  "participando",
  "aceit", // aceito, aceita, aceite
  "negociad", // negociado, negociada
  "aprovad", // aprovado, aprovada
  "vigente",
  "ativa",
  "ativo",
  "em campanha",
  "confirmad", // confirmado, confirmada
];

/**
 * Prefixos que NEGAM o termo seguinte.
 *
 * "Não participando" contém "participando" e seria lido como oferta
 * fechada — quando é exatamente o contrário: o anúncio está fora da
 * campanha e é justamente o que se quer processar. Casar por substring
 * sem olhar a negação inverte a regra no único caso em que ela mais
 * importa.
 */
const NEGACOES = ["nao ", "sem ", "fora "];

/**
 * A linha já está fechada com o canal?
 *
 * Status vazio ou desconhecido devolve `false` — a linha segue para
 * análise. É a escolha conservadora na direção certa: exportação antiga
 * não trazia a coluna de status, e bloquear por ausência faria o sistema
 * parar de processar planilhas que sempre funcionaram.
 */
export function ofertaJaFechada(status: string): boolean {
  const s = norm(status);
  if (!s) return false;
  // `norm` já tirou os acentos: "não" chega aqui como "nao".
  if (NEGACOES.some((n) => s.startsWith(n))) return false;
  return STATUS_FECHADO.some((termo) => s.includes(termo));
}

/**
 * A célula de ação aceita uma escolha positiva?
 *
 * Quando a validação da célula existe, ela lista o que o canal aceita ali.
 * Se nenhuma das opções for uma ação de entrar na campanha, escrever
 * naquela célula produz um valor que o canal recusa no retorno — e a
 * planilha inteira volta com erro por causa de uma linha.
 *
 * Sem validação nenhuma, devolve `true`: é o caso das exportações antigas,
 * que não traziam a lista e sempre foram processadas.
 */
export function acaoEditavel(opcoes: string[] | null): boolean {
  if (!opcoes || !opcoes.length) return true;
  return opcoes.some((o) => {
    const n = norm(o);
    return n.startsWith("participar") || n.startsWith("aplicar");
  });
}

export type LinhaProcessada = {
  /**
   * Identidade da linha: arquivo + número da linha na planilha.
   * O MLB não serve — o mesmo anúncio aparece em várias linhas da mesma
   * campanha, com preços diferentes.
   */
  id: string;
  /** Número da linha na planilha de origem, para achar o item lá. */
  linha: number;
  arquivo: string;
  /**
   * Onde escrever para mudar a decisão desta linha, e o que escrever.
   *
   * O usuário confere o resultado e discorda de algumas linhas — quer
   * aceitar uma que o sistema recusou. Sem a coluna e os rótulos aqui, o
   * ajuste teria que reprocessar a planilha inteira para descobrir os
   * dois, e os rótulos mudam por campanha: umas aceitam "Participar", as
   * outras "Aplicar proposta".
   *
   * `editavel` é falso na oferta já fechada com o canal, que não se
   * mexe nem a pedido: reescrevê-la troca um acordo vigente por outro que
   * ainda precisaria passar pelo canal.
   */
  /** A aba onde esta linha vive — o ajuste manual precisa dela. */
  aba: string;
  colunaAcao: string;
  colunaPreco: string;
  acaoPositiva: string;
  acaoNegativa: string;
  editavel: boolean;
  mlb: string;
  sku: string;
  titulo: string;
  campanha: string;
  tipoAnuncio: string;
  tipoCampanha: "Com Redução" | "Sem Redução" | "Campanha nossa";
  /** Preço cheio publicado hoje, sem promoção. */
  precoOriginal: number | null;
  /** O preço final que o canal propôs na planilha. */
  precoPropostoML: number | null;
  /** O preço que efetivamente vai para a planilha de volta. */
  precoOferta: number | null;
  /** O preço que a Fórmula base diz que preserva a margem. */
  precoTabela: number;
  /**
   * Piso: o menor preço que esta rodada aceita — tabela menos a
   * tolerância escolhida no processamento.
   */
  precoPiso: number;
  /**
   * Piso com o desconto extra aplicado, quando há.
   *
   * Nulo nas campanhas COM redução de tarifa: ali o preço é do canal, e
   * não há preço nosso para descontar. Mostrar um número nesse caso
   * sugeriria uma alavanca que não existe.
   */
  precoComExtra: number | null;
  reducaoTarifa: string;
  desconto: number | null;
  /**
   * Distância entre o proposto pelo canal e o preço de tabela.
   * Positiva = sobra (dá para descontar mais).
   * Negativa = falta (o proposto está abaixo do que a margem aguenta).
   */
  folga: number | null;
  decisao: string;
  aprovado: boolean;
  recalculado: boolean;
  motivo: string;
  tags: Tag[];
};

export type ResultadoPlanilha = {
  arquivo: string;
  /** O nome da aba processada — o editor cirúrgico acha a planilha por ele. */
  aba: string;
  campanha: string;
  buffer: Buffer;
  linhas: LinhaProcessada[];
  itensRelatorio: ReportItem[];
};

export async function processarPlanilha(
  buffer: Buffer,
  nomeArquivo: string,
  formulaData: FormulaBaseData,
  descontoExtra = 0,
  /** Simulação: livro já aberto e sem gerar o arquivo de volta. */
  simular?: ExcelJS.Workbook
): Promise<ResultadoPlanilha> {
  const campanhaBase = nomeArquivo.replace(/\.xlsx$/i, "");

  const workbook = simular ?? new ExcelJS.Workbook();
  if (!simular) await workbook.xlsx.load(buffer as any);

  let targetWorksheet: ExcelJS.Worksheet | null = null;
  let headerRowIndex = 0;

  /*
   * As quatro colunas sem as quais a planilha não é processável. Ficam
   * numa constante porque servem a dois usos: pontuar qual linha é o
   * cabeçalho, e recusar o arquivo quando nenhuma linha as tem.
   */
  const OBRIGATORIAS = [
    { exatos: ["sku"], contem: ["sku"] },
    {
      exatos: ["item_id", "mlb", "número do anúncio", "código do anúncio"],
      contem: ["item_id", "número do anúncio", "código do anúncio"],
    },
    {
      // "precio final" e "recibes": o Meli exporta rótulos em espanhol
      // mesmo em conta portuguesa, e o nome técnico é o que não muda.
      exatos: ["final_price", "preço final", "precio final"],
      contem: ["preço final", "precio final"],
    },
    {
      exatos: ["action", "o que você quer fazer com este anúncio?", "ação"],
      contem: ["o que você quer fazer"],
    },
  ];

  for (const worksheet of workbook.worksheets) {
    const foundHeaders: number[] = [];
    for (let i = 1; i <= Math.min(100, worksheet.rowCount); i++) {
      const rowValues = worksheet.getRow(i).values as any[];
      if (
        rowValues &&
        rowValues.some((v) => {
          const text = extractText(v).toLowerCase();
          return (
            text === "item_id" ||
            text === "sku" ||
            text === "número do anúncio" ||
            text === "código do anúncio"
          );
        })
      ) {
        foundHeaders.push(i);
      }
    }

    if (foundHeaders.length > 0) {
      /*
       * A linha de cabeçalho é a que RESOLVE MAIS colunas obrigatórias,
       * não a mais profunda.
       *
       * A planilha do Meli repete o cabeçalho em três alturas: nomes
       * técnicos em cima (ITEM_ID, FINAL_PRICE) e rótulos traduzidos
       * embaixo. Pegar a mais profunda funcionou até o Meli exportar a
       * coluna 9 como "Precio final" — em espanhol, numa conta em
       * português. O leitor não achava "preço final", e a planilha inteira
       * era recusada por "faltam colunas obrigatórias" enquanto a coluna
       * estava lá, com outro nome.
       *
       * Os nomes técnicos não mudam com o idioma da conta. Pontuando cada
       * candidata, a linha técnica ganha sozinha quando os rótulos vêm
       * traduzidos, e a lógica antiga continua valendo no empate — que é o
       * caso do cabeçalho mesclado que motivou a regra original.
       */
      let melhor = { linha: 0, pontos: -1 };
      for (const candidata of foundHeaders) {
        const vals = worksheet.getRow(candidata).values as any[];
        const pontos = OBRIGATORIAS.reduce(
          (s, alvo) => s + (localizar(vals, alvo.exatos, alvo.contem) === -1 ? 0 : 1),
          0
        );
        // >= e não >: no empate fica a mais profunda, como antes.
        if (pontos >= melhor.pontos) melhor = { linha: candidata, pontos };
      }

      headerRowIndex = melhor.linha;
      targetWorksheet = worksheet;
      break;
    }
  }

  if (!targetWorksheet || headerRowIndex === 0) {
    throw new Error(
      `${nomeArquivo}: não encontrei a coluna ITEM_ID, SKU ou Código do anúncio.`
    );
  }

  const headerRow = targetWorksheet.getRow(headerRowIndex).values as any[];

  /**
   * Localiza uma coluna pelo cabeçalho.
   *
   * Duas listas SEPARADAS de propósito: `exatos` casa o rótulo inteiro e tem
   * prioridade; `contem` é o plano B, por substring.
   *
   * O projeto anterior usava uma lista só, aceitando substring para todos os
   * termos. Com o termo "ação" isso escolhia a coluna "Avaliação do desconto"
   * — que é uma FÓRMULA — em vez de "O que você quer fazer com este anúncio?".
   * Nas campanhas sem redução de tarifa a decisão ia parar na coluna errada e
   * a coluna certa ficava vazia. Por isso "ação" nunca entra em `contem`.
   */
  const findCol = (exatos: string[], contem: string[] = []) =>
    localizar(headerRow, exatos, contem);

  const brl = (v: number | null) =>
    v == null ? "sem preço" : `R$ ${v.toFixed(2).replace(".", ",")}`;

  const skuColIndex = findCol(["sku"], ["sku"]);
  const mlbColIndex = findCol(
    ["item_id", "mlb", "número do anúncio", "código do anúncio"],
    ["item_id", "número do anúncio", "código do anúncio"]
  );
  const originalPriceColIndex = findCol(
    ["original_price", "preço original"],
    ["preço original"]
  );
  const finalPriceColIndex = findCol(
    ["final_price", "preço final", "precio final"],
    ["preço final", "precio final"]
  );
  const saleFeeColIndex = findCol(
    ["sale_fee", "redução nas suas tarifas de venda"],
    ["redução nas suas tarifas", "tarifa de venda"]
  );
  const actionColIndex = findCol(
    ["action", "o que você quer fazer com este anúncio?", "ação"],
    ["o que você quer fazer"]
  );
  const dateColIndex = findCol(["date", "data", "vigência"], ["vigência"]);
  const tituloColIndex = findCol(
    ["title", "título do anúncio", "titulo do anuncio"],
    ["título do anúncio"]
  );
  const tipoAnuncioColIndex = findCol(
    ["tipo de anúncio", "listing_type", "tipo de anuncio"],
    ["tipo de anúncio", "listing_type"]
  );
  /*
   * O status da linha na campanha: "Participando" ou "Nova proposta".
   *
   * "status" sozinho não entra em `exatos`: a planilha tem outras colunas
   * cujo rótulo começa assim, e casar a errada faria o sistema pular linhas
   * que deveria processar. Coluna ausente é tolerada — exportações antigas
   * não a traziam, e aí todas as linhas são tratadas como antes.
   */
  const statusColIndex = findCol(
    ["status da promoção", "status da promocao", "promotion_status"],
    ["status da promo"]
  );

  /*
   * ── Campanha nossa ou do canal? ────────────────────────────────────
   *
   * Muda o que é ajustável, e por isso não pode ser adivinhado errado.
   *
   * Nas campanhas do CANAL o preço vem proposto e a decisão é binária. Nas
   * que NÓS criamos no painel do Mercado Livre, a porcentagem é nossa de
   * escolher e o preço final é consequência dela — então o sistema pode
   * mexer para cima também, não só para baixo.
   *
   * O reconhecimento é pelos nomes TÉCNICOS da primeira linha, que o canal
   * escreve em inglês em qualquer idioma de conta. Toda planilha proposta
   * pelo canal traz `PROMO_TYPE` e `CANDIDATE_ID` — são o identificador da
   * proposta dele. A nossa não tem nenhum dos dois, e usa `PROMOTION_NAME`
   * e `DATE_VALIDITY` onde as dele usam `PROMO_NAME` e `DATE`.
   *
   * `DISCOUNT_PERCENTAGE` sozinho NÃO serve de marca: "O melhor de todos os
   * dias" também o tem, e é campanha do canal.
   *
   * Assim continua valendo subir planilhas de tipos diferentes juntas, cada
   * uma lida com a sua lógica — que é como o sistema já funcionava.
   */
  const tecnicos = new Set<string>();
  for (const v of (targetWorksheet.getRow(1).values as any[]) ?? []) {
    const nome = extractText(v).trim().toUpperCase();
    if (nome) tecnicos.add(nome);
  }

  const descontoPctColIndex = (() => {
    const row1 = (targetWorksheet!.getRow(1).values as any[]) ?? [];
    for (let c = 1; c < row1.length; c++) {
      if (extractText(row1[c]).trim().toUpperCase() === "DISCOUNT_PERCENTAGE") return c;
    }
    return findCol(["discount_percentage"], []);
  })();

  /*
   * O subtipo da proposta, na linha técnica.
   *
   * `AUTOMATIC` é a relâmpago automática: o canal define o preço e a
   * coluna de preço final, apesar de dizer "Você pode alterar esta
   * coluna", NÃO aceita número diferente do proposto. Quem reescreve ali
   * recebe de volta "Devido a um erro, não foi possível programar este
   * produto" — e a linha fica fora da campanha.
   *
   * Aconteceu em 19/10/2026 na Bom de Compras: sete anúncios voltaram
   * recusados, todos AUTOMATIC, todos com o preço de tabela escrito por
   * cima da proposta do canal. As outras oito linhas do mesmo arquivo,
   * que não são automáticas, mantiveram o preço e passaram.
   */
  const subTipoColIndex = (() => {
    const row1 = (targetWorksheet!.getRow(1).values as any[]) ?? [];
    for (let c = 1; c < row1.length; c++) {
      if (extractText(row1[c]).trim().toUpperCase() === "PROMO_SUB_TYPE") return c;
    }
    return -1;
  })();

  /*
   * Onde o preço aceita mudar, dito pela própria planilha.
   *
   * A coluna de preço traz um aviso no cabeçalho: "Você pode alterar esta
   * coluna" ou "Não altere esta coluna". Nas 28 planilhas reais conferidas
   * em dez/2026, as de redução de tarifa dizem "Não altere" (pré-acordo e
   * co-participada) ou só liberam célula azul-claro, que nenhuma linha com
   * redução tinha. A exceção é a linha com FLEX_EDIT_TYPE = PRICE.
   */
  const colTecnica = (nome: string) => {
    const row1 = (targetWorksheet!.getRow(1).values as any[]) ?? [];
    for (let c = 1; c < row1.length; c++) if (extractText(row1[c]).trim().toUpperCase() === nome) return c;
    return -1;
  };
  const flexColIndex = colTecnica("FLEX_EDIT_TYPE");
  let precoBloqueado = false;
  if (finalPriceColIndex !== -1) {
    for (let r = 1; r <= headerRowIndex + 3; r++) {
      if (/n[ãa]o altere|no modifiques/i.test(extractText(targetWorksheet.getRow(r).getCell(finalPriceColIndex).value))) precoBloqueado = true;
    }
  }

  const campanhaPropria =
    (tecnicos.has("PROMOTION_NAME") || tecnicos.has("DATE_VALIDITY")) &&
    !tecnicos.has("PROMO_TYPE") &&
    !tecnicos.has("CANDIDATE_ID") &&
    !tecnicos.has("SALE_FEE") &&
    descontoPctColIndex !== -1 &&
    originalPriceColIndex !== -1;

  if (
    skuColIndex === -1 ||
    mlbColIndex === -1 ||
    finalPriceColIndex === -1 ||
    actionColIndex === -1
  ) {
    throw new Error(
      `${nomeArquivo}: faltam colunas obrigatórias — SKU, código do anúncio, preço final e ação.`
    );
  }

  let localCampanha = campanhaBase;

  // Os rótulos da coluna de ação mudam por campanha ("Participar" ou
  // "Aplicar proposta"). Vêm da validação de dados da própria célula.
  let positiveAction = "Participar";
  let negativeAction = "Não participar";

  const firstDataRow = targetWorksheet.getRow(headerRowIndex + 1);
  const actionValidation = firstDataRow.getCell(actionColIndex).dataValidation;

  if (actionValidation?.formulae?.[0]) {
    const options = String(actionValidation.formulae[0]).replace(/['"]/g, "").split(",");
    if (options.length >= 2) {
      positiveAction = options[0].trim();
      negativeAction = options[1].trim();
    }
  }

  const linhas: LinhaProcessada[] = [];
  const itensRelatorio: ReportItem[] = [];
  const xmlUpdates: { rowIndex: number; colLetter: string; value: string | number }[] = [];

  let isDateExtracted = false;

  for (let i = headerRowIndex + 1; i <= targetWorksheet.rowCount; i++) {
    const row = targetWorksheet.getRow(i);

    const rawMlb = extractText(row.getCell(mlbColIndex).value).trim();
    const rawSku = extractText(row.getCell(skuColIndex).value).trim();

    // os dados começam na primeira linha cujo código casa com ^MLB\d+$
    if (!/^MLB\d+$/i.test(rawMlb)) continue;

    if (!isDateExtracted && dateColIndex !== -1) {
      const dataCampanha = extractText(row.getCell(dateColIndex).value).trim();
      if (dataCampanha && dataCampanha !== "Vigência") {
        localCampanha = `${localCampanha} | ${dataCampanha}`;
      }
      isDateExtracted = true;
    }

    // Os rótulos são lidos POR LINHA, não uma vez para a planilha inteira.
    // Uma mesma exportação mistura campanhas de tipos diferentes: umas pedem
    // "Aplicar proposta / Não aplicar", outras "Participar / Não participar".
    // O projeto anterior travava no primeiro rótulo encontrado e escrevia o
    // texto errado nas linhas do outro tipo — o canal recusa esse valor.
    let acaoPositiva = positiveAction;
    let acaoNegativa = negativeAction;

    /*
     * As opções que a célula de ação oferece NESTA linha.
     *
     * Guardadas para além dos rótulos: é a lista que diz se a linha ainda
     * aceita escolha. Uma oferta já fechada costuma vir sem validação ou
     * com opções que não incluem entrar na campanha.
     */
    let opcoesAcao: string[] | null = null;
    const rowValidation = row.getCell(actionColIndex).dataValidation;
    if (rowValidation?.formulae?.[0]) {
      const options = String(rowValidation.formulae[0]).replace(/['"]/g, "").split(",");
      opcoesAcao = options.map((o) => o.trim()).filter(Boolean);
      if (options.length >= 2) {
        acaoPositiva = options[0].trim();
        acaoNegativa = options[1].trim();
      }
    }

    const fpStr = extractText(row.getCell(finalPriceColIndex).value).replace(",", ".");
    const finalPrice = fpStr ? parseFloat(fpStr) : null;

    const sfStr =
      saleFeeColIndex !== -1
        ? extractText(row.getCell(saleFeeColIndex).value).replace(",", ".")
        : "";
    const saleFee = sfStr ? parseFloat(sfStr) : null;

    const opStr =
      originalPriceColIndex !== -1
        ? extractText(row.getCell(originalPriceColIndex).value).replace(",", ".")
        : "";
    const originalPrice = opStr ? parseFloat(opStr) : null;

    const tipoAnuncio =
      tipoAnuncioColIndex !== -1
        ? extractText(row.getCell(tipoAnuncioColIndex).value).trim()
        : "N/A";

    let result = processItem(
      rawMlb,
      rawSku,
      saleFee,
      finalPrice,
      originalPrice,
      formulaData,
      acaoPositiva,
      acaoNegativa,
      descontoExtra,
      undefined,
      campanhaPropria
    );

    /*
     * Proposta de preço TRAVADO: decide, não reescreve. Vale também para a
     * redução de tarifa em que a planilha não deixa mexer no preço.
     *
     * O motor calculou o nosso mínimo e quis escrevê-lo na planilha. Numa
     * relâmpago automática isso faz o canal recusar a linha inteira. Aqui
     * a pergunta vira binária, que é o que a campanha permite: a proposta
     * do canal cobre o nosso mínimo? Cobre, participa no preço dele; não
     * cobre, fica de fora com o motivo escrito.
     */
    const subTipo =
      subTipoColIndex !== -1
        ? extractText(row.getCell(subTipoColIndex).value).trim().toUpperCase()
        : "";
    const comReducao = saleFee !== null && saleFee > 0;
    const flexPreco = flexColIndex !== -1 && extractText(row.getCell(flexColIndex).value).trim().toUpperCase() === "PRICE";
    const precoTravado = subTipo === "AUTOMATIC" || (!campanhaPropria && (precoBloqueado || (comReducao && !flexPreco)));
    if (precoTravado && result.newPrice !== null) {
      const minimo = result.newPrice;
      const cobre = finalPrice != null && finalPrice >= minimo - 0.01;
      result = cobre
        ? { ...result, newPrice: null }
        : {
            ...result,
            action: acaoNegativa,
            newPrice: null,
            pendencia: `${subTipo === "AUTOMATIC" ? "oferta relâmpago automática: " : ""}o canal propõe ${brl(finalPrice)} e o mínimo é ${brl(minimo)} — nesta campanha o preço não pode ser alterado`,
          };
    }

    /*
     * O preço que o canal propõe é TETO, não sugestão.
     *
     * Promoção é desconto: dá para oferecer mais barato que o canal pediu,
     * nunca mais caro. Quem escreve um preço acima da proposta está
     * contrapropondo um desconto MENOR, e o canal devolve a linha com "O
     * preço final que você configurou para a oferta não é confiável".
     *
     * A Imprimil tentou duas vezes na campanha 11.11, em 20 e 21/10/2026.
     * Nas catorze linhas da primeira o preço de tabela foi escrito por cima
     * da proposta — 16,03 onde o canal propunha 15,58. Recusadas, todas.
     *
     * A segunda tentativa saiu de um palpite meu que estava errado: supus
     * que o problema era a porcentagem ter ficado desencontrada do preço, e
     * passei a escrever as duas juntas. Recusadas de novo, todas as treze —
     * e a proposta do próprio canal mostra por que o palpite não colava:
     * 25,90 com 40% daria 15,54, e o canal propõe 15,58. A porcentagem da
     * planilha é informativa, arredondada; o preço final é o que vale.
     *
     * O que as duas tentativas tinham em comum era o preço ter SUBIDO. É
     * isso que o canal recusa, e é só isso que este guarda impede.
     *
     * Quando a proposta não alcança o nosso mínimo, a linha fica de fora
     * com o motivo escrito — que é a informação que interessa: nesta
     * campanha, por este preço, não dá.
     */
    if (
      !campanhaPropria &&
      result.newPrice !== null &&
      finalPrice != null &&
      result.newPrice > finalPrice + 0.01
    ) {
      result = {
        ...result,
        action: acaoNegativa,
        newPrice: null,
        pendencia: `o canal propõe ${brl(finalPrice)} e o nosso mínimo é ${brl(result.newPrice)} — nesta campanha o preço não pode subir`,
      };
    }

    /*
     * SÓ SE ESCREVE NA LINHA QUE AINDA ESTÁ EM ABERTO.
     *
     * Duas portas, e as duas precisam estar abertas:
     *
     *   1. O STATUS não pode indicar oferta fechada. Antes o guarda era
     *      só a igualdade com "participando", o que deixava passar
     *      "Aceita", "Negociado" e as variações que o canal usa.
     *   2. A CÉLULA DE AÇÃO precisa oferecer entrar na campanha. Se a
     *      validação lista outra coisa, escrever ali produz um valor que
     *      o canal recusa no retorno — e a planilha inteira volta com
     *      erro por causa de uma linha.
     *
     * Reescrever a ação ou o preço de uma oferta já aceita troca um acordo
     * que está no ar, e no preço em que foi aprovado, por outro que ainda
     * precisaria passar pelo canal. O anúncio sai da campanha enquanto
     * isso, e ninguém percebe até a venda cair.
     *
     * A linha continua sendo ANALISADA e aparece na lista com o que a
     * tabela diria. Só não é escrita — assim dá para ver quando uma oferta
     * em vigor ficou abaixo da margem, sem que o sistema a derrube
     * sozinho.
     */
    const statusPromo =
      statusColIndex !== -1
        ? extractText(row.getCell(statusColIndex).value).trim()
        : "";
    const jaFechada = ofertaJaFechada(statusPromo);
    const podeEscolher = acaoEditavel(opcoesAcao);
    const jaParticipando = jaFechada || !podeEscolher;
    const acaoAtual = extractText(row.getCell(actionColIndex).value).trim();

    if (!jaParticipando) {
      xmlUpdates.push({
        rowIndex: i,
        colLetter: getColLetter(actionColIndex),
        value: result.action,
      });

      /*
       * Na campanha NOSSA quem manda é a porcentagem: o canal recalcula o
       * preço final a partir dela, então escrever só o preço faria a
       * planilha voltar com o valor antigo, ou recusada por "não é possível
       * alterar o preço final". Os dois vão juntos — a porcentagem porque é
       * a alavanca, e o preço para a planilha mostrar o mesmo número que o
       * canal vai calcular.
       */
      if (campanhaPropria && result.newPercentage != null) {
        xmlUpdates.push({
          rowIndex: i,
          colLetter: getColLetter(descontoPctColIndex),
          value: result.newPercentage,
        });
      }

      if (result.newPrice !== null) {
        xmlUpdates.push({
          rowIndex: i,
          colLetter: getColLetter(finalPriceColIndex),
          value: result.newPrice,
        });
      }
    }

    const tabela = result.tabelaCalculada || 0;

    /*
     * O preço que de fato vai para o canal.
     *
     * Estava calculado vinte linhas abaixo, depois do relatório já ter
     * sido montado — e o relatório usava `finalPrice`, que é a PROPOSTA
     * lida da planilha de entrada, antes de qualquer decisão. Nas
     * campanhas sem redução de tarifa os dois números são diferentes: a
     * proposta é o desconto que o canal pede, e o aplicado é o preço de
     * tabela que a lógica escreve por cima.
     *
     * O resultado era uma linha dizendo "Aprovado" ao lado de um preço
     * abaixo do mínimo — um preço que nunca foi enviado a lugar nenhum.
     * Onde o canal já reduziu a tarifa não há preço novo, e o aplicado
     * cai na própria proposta, que é o certo.
     */
    const precoFinalAplicado =
      !jaParticipando && result.newPrice !== null
        ? result.newPrice
        : finalPrice || 0;

    const diferencaRS = tabela > 0 ? precoFinalAplicado - tabela : null;
    const diferencaPerc =
      tabela > 0 ? (precoFinalAplicado - tabela) / tabela : null;

    // Compara com o rótulo positivo DESTA linha, não com uma lista fixa.
    // Quem já participa continua dentro: a planilha volta com a ação
    // original, então conta como aprovado.
    const aprovado = jaParticipando ? true : result.action === acaoPositiva;
    const tipoCampanha: "Com Redução" | "Sem Redução" | "Campanha nossa" =
      campanhaPropria
        ? "Campanha nossa"
        : saleFee !== null && saleFee > 0
          ? "Com Redução"
          : "Sem Redução";

    itensRelatorio.push({
      campanha: localCampanha,
      mlb: rawMlb,
      sku: rawSku,
      tipoCampanha,
      precoOriginal: originalPrice,
      propostaML: finalPrice,
      precoAplicado: precoFinalAplicado,
      tarifaReduzida: saleFee,
      precoTabela: tabela,
      diferencaRS,
      diferencaPerc,
      status: jaParticipando ? "Mantido" : aprovado ? "Aprovado" : "Reprovado",
      motivo: jaFechada
        ? `Oferta já fechada com o canal (${statusPromo}) — linha não alterada`
        : !podeEscolher
          ? "A célula de ação não oferece entrar na campanha — linha não alterada"
          : result.pendencia || "OK",
    });

    // Folga = quanto o preço que sai na planilha (ou a proposta, se não mexemos) está acima do preço de
    // tabela. Positiva sobra margem, negativa a margem não fecha.
    const folga =
      precoFinalAplicado > 0 && tabela > 0 ? +(precoFinalAplicado - tabela).toFixed(2) : null;

    const folgaPiso = toleranciaDoCaso(
      formulaData,
      campanhaPropria ? "nossa" : saleFee !== null && saleFee > 0 ? "reducao" : "semReducao"
    );
    const tags: Tag[] = [];
    // Duas razões distintas para não escrever, duas tags: a leitura da
    // lista de revisão precisa dizer QUAL foi.
    if (jaFechada) tags.push("participando");
    if (!podeEscolher) tags.push("sem_acao_disponivel");

    // Na campanha nossa o preço é nosso: vale o que sai, não o que veio na planilha.
    const precoNosso = campanhaPropria && !jaParticipando && aprovado;
    const avaliado = precoNosso ? precoFinalAplicado : finalPrice;
    if (avaliado !== null && tabela > 0 && tabela > avaliado + (precoNosso ? 0.01 : 0)) {
      tags.push("tabela_acima_ml");
    } else if (precoNosso && tabela > 0 && finalPrice !== null && Math.abs(finalPrice - precoFinalAplicado) > 0.01) {
      tags.push("ajustado_tabela");
    }
    if (originalPrice && tabela > 0 && tabela > originalPrice) {
      tags.push("tabela_acima_original");
    }
    // Recusado por pouco: faltou até R$ 100 para o preço proposto alcançar
    // a tabela. Vale um segundo olhar antes de deixar a campanha passar.
    if (!aprovado && folga !== null && folga < 0 && Math.abs(folga) <= 100) {
      tags.push("quase");
    }
    // Aprovado com sobra: dava para descontar mais e a margem ainda fecharia.
    // Na nossa a sobra é só o arredondamento da porcentagem inteira.
    if (aprovado && !precoNosso && folga !== null && folga > 0) {
      tags.push("folga");
    }

    linhas.push({
      aba: targetWorksheet.name,
      colunaAcao: getColLetter(actionColIndex),
      colunaPreco: finalPriceColIndex === -1 ? "" : getColLetter(finalPriceColIndex),
      acaoPositiva,
      acaoNegativa,
      editavel: !jaParticipando,
      id: `${nomeArquivo}#${i}`,
      linha: i,
      arquivo: nomeArquivo,
      mlb: rawMlb,
      sku: rawSku,
      titulo: tituloColIndex !== -1
        ? extractText(row.getCell(tituloColIndex).value).trim()
        : "",
      campanha: localCampanha,
      tipoAnuncio,
      tipoCampanha,
      precoOriginal: originalPrice,
      precoPropostoML: finalPrice,
      precoOferta: precoFinalAplicado,
      precoTabela: tabela,
      /* A tolerância de cada tipo de campanha: na nossa, só com a chave ligada. */
      precoPiso: tabela > 0 ? precoPiso(tabela, folgaPiso) : 0,
      /*
       * Só faz sentido onde existe preço NOSSO para descontar — ou seja,
       * onde o motor escolhe o preço. Com redução de tarifa o preço é do
       * canal, e mostrar um número aqui sugeriria uma alavanca que não
       * existe.
       *
       * "Campanha nossa" entra: ali o extra desloca o alvo da porcentagem,
       * e sem esta linha a coluna mostrava "—" enquanto o motor já tinha
       * aplicado o desconto.
       */
      precoComExtra:
        tabela > 0 &&
        descontoExtra > 0 &&
        (tipoCampanha === "Sem Redução" || tipoCampanha === "Campanha nossa")
          ? precoComExtra(
              tabela,
              descontoExtra,
              // Mesma base do motor: em piso, sem redução, o extra sai do mínimo.
              formulaData.regra?.comoUsar === "piso" && !campanhaPropria ? folgaPiso : undefined
            )
          : null,
      reducaoTarifa: sfStr || "Não",
      desconto:
        originalPrice && originalPrice > 0
          ? ((originalPrice - precoFinalAplicado) / originalPrice) * 100
          : null,
      folga,
      decisao: jaParticipando ? acaoAtual || acaoPositiva : result.action,
      aprovado,
      recalculado: !jaParticipando && result.newPrice !== null,
      motivo: jaFechada
        ? `Oferta já fechada com o canal (${statusPromo}) — linha não alterada`
        : !podeEscolher
          ? "A célula de ação não oferece entrar na campanha — linha não alterada"
          : result.pendencia || "",
      tags,
    });
  }

  // Edição cirúrgica: mexe só nas células decididas, preservando fórmulas,
  // formatação e as demais abas do arquivo original do canal.
  const bufferSaida = simular ? buffer : await surgicallyEditExcel(buffer, targetWorksheet.name, xmlUpdates);

  return {
    arquivo: nomeArquivo,
    aba: targetWorksheet.name,
    campanha: localCampanha,
    buffer: bufferSaida,
    linhas,
    itensRelatorio,
  };
}

import ExcelJS from "exceljs";
import { processarPlanilha, type LinhaProcessada } from "./processar";
import { CHAVES_PADRAO, PRECOS_DA_OFERTA, lerChaves, type CasoPlanilha, type ChavesPlanilha, type FormulaBaseData, type PrecoDaOferta } from "./motor-promocoes";

/** Uma mudança possível: virar uma chave, ou trocar o preço da oferta de um tipo. */
export type CodigoEfeito = Exclude<keyof ChavesPlanilha, "aumentoPct" | `${CasoPlanilha}Preco`> | `${CasoPlanilha}Preco:${PrecoDaOferta}`;

/** Todas as mudanças de um passo, com as chaves que cada uma daria. */
export function mudancas(atual: ChavesPlanilha): [CodigoEfeito, ChavesPlanilha][] {
  const saida: [CodigoEfeito, ChavesPlanilha][] = [];
  for (const k of Object.keys(CHAVES_PADRAO) as (keyof ChavesPlanilha)[]) {
    const v = atual[k];
    if (typeof v === "boolean") saida.push([k as CodigoEfeito, { ...atual, [k]: !v }]);
    else if (typeof v === "string") for (const p of PRECOS_DA_OFERTA) if (p !== v) saida.push([`${k}:${p}` as CodigoEfeito, { ...atual, [k]: p }]);
  }
  return saida;
}

export type EfeitoChave = {
  entram: number;
  saem: number;
  precos: number;
  exemplos: { mlb: string; titulo: string; antes: string; depois: string }[];
};
export type Simulacao = {
  lidos: number;
  participam: number;
  reescritos: number;
  /** O que muda nas planilhas enviadas com cada mudança, uma por vez. */
  efeitos: Partial<Record<CodigoEfeito, EfeitoChave>>;
};

const reais = (v: number | null) => (v == null ? "—" : `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const resumo = (l: LinhaProcessada) => (l.aprovado ? reais(l.precoOferta) : "fica fora");

/** Compara duas rodadas linha a linha. */
export function comparar(antes: LinhaProcessada[], depois: LinhaProcessada[]): EfeitoChave {
  const e: EfeitoChave = { entram: 0, saem: 0, precos: 0, exemplos: [] };
  const novas = new Map(depois.map((l) => [l.id, l]));
  for (const a of antes) {
    const d = novas.get(a.id);
    if (!d) continue;
    if (a.aprovado !== d.aprovado) { if (d.aprovado) e.entram++; else e.saem++; }
    else if (a.aprovado && Math.abs((a.precoOferta ?? 0) - (d.precoOferta ?? 0)) > 0.005) e.precos++;
    else continue;
    if (e.exemplos.length < 3) e.exemplos.push({ mlb: a.mlb, titulo: a.titulo || a.sku, antes: resumo(a), depois: resumo(d) });
  }
  return e;
}

/** Processa as planilhas uma vez como está e uma com cada mudança. Não grava nada. */
export async function simularRegras(
  arquivos: { nome: string; buffer: Buffer }[],
  base: FormulaBaseData,
  descontoExtra: number
): Promise<Simulacao> {
  const livros = await Promise.all(arquivos.map(async (a) => {
    const livro = new ExcelJS.Workbook();
    await livro.xlsx.load(a.buffer as never);
    return { ...a, livro };
  }));
  const rodar = async (b: FormulaBaseData) => {
    const linhas: LinhaProcessada[] = [];
    for (const a of livros) linhas.push(...(await processarPlanilha(a.buffer, a.nome, b, descontoExtra, a.livro)).linhas);
    return linhas;
  };
  const regra = { modo: "tabela" as const, margemMinima: 0, ...base.regra };
  const atual = await rodar(base);
  const efeitos: Simulacao["efeitos"] = {};
  for (const [codigo, chaves] of mudancas(lerChaves(regra.chaves))) {
    efeitos[codigo] = comparar(atual, await rodar({ ...base, regra: { ...regra, chaves } }));
  }
  return {
    lidos: atual.length,
    participam: atual.filter((l) => l.aprovado).length,
    reescritos: atual.filter((l) => l.recalculado).length,
    efeitos,
  };
}

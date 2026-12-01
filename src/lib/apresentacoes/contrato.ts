export type Unidade = "BRL" | "numero" | "percentual" | "pp";
export type Ponto = { rotulo: string; valor: number; anterior?: number | null };
export type Cena = {
 id: string; capitulo: string; titulo: string; valor?: number; unidade?: Unidade;
 comparacao?: string; pontos?: Ponto[]; visual?: "barras" | "linha"; chartUnit?: Unidade; seriesLabel?: string; comparisonLabel?: string; evidencia?: string;
 acao?: string; fonte: string; nota?: string;
};
export type Manifesto = {
 schemaVersion: 1; operationId: string; empresa: string; titulo: string;
 de: string; ate: string; asOf: string; tipo: "automatica" | "executiva";
 pricingMode: "tabela"; cenas: Cena[]; lacunas: string[];
};
const str = (v: unknown, n: number): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= n;
const opt = (v: unknown,n: number) => v === undefined || str(v,n);
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
export function dataValida(v: unknown): v is string {
 if (!str(v,10) || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
 const d = new Date(v + "T00:00:00Z");
 return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === v;
}
export function validarManifesto(v: unknown, op: string): v is Manifesto {
 if (!v || typeof v !== "object") return false;
 const m = v as Manifesto;
 if (m.schemaVersion !== 1 || m.operationId !== op || m.pricingMode !== "tabela" ||
 !["automatica","executiva"].includes(m.tipo) || !str(m.empresa,160) || !str(m.titulo,160) ||
 !dataValida(m.de) || !dataValida(m.ate) || m.de > m.ate || !str(m.asOf,40) || !Number.isFinite(Date.parse(m.asOf)) ||
 !Array.isArray(m.cenas) || m.cenas.length < 1 || m.cenas.length > 100 ||
 !Array.isArray(m.lacunas) || m.lacunas.length > 60 || !m.lacunas.every(x => str(x,500))) return false;
 const ids = new Set<string>();
 return m.cenas.every(c => {
  if (!c || typeof c !== "object" || !str(c.id,100) || ids.has(c.id) || !str(c.capitulo,80) || !str(c.titulo,160) ||
  !str(c.fonte,250) || !opt(c.comparacao,300) || !opt(c.evidencia,500) || !opt(c.acao,300) || !opt(c.nota,500) ||
  (c.valor !== undefined && (!num(c.valor) || !c.unidade)) ||
  (c.unidade !== undefined && !["BRL","numero","percentual","pp"].includes(c.unidade)) ||
  (c.visual !== undefined && !["barras","linha"].includes(c.visual)) ||
  (c.chartUnit !== undefined && !["BRL","numero","percentual","pp"].includes(c.chartUnit)) || !opt(c.seriesLabel,60) || !opt(c.comparisonLabel,60)) return false;
  ids.add(c.id);
  return c.pontos === undefined || (Array.isArray(c.pontos) && c.pontos.length <= 120 && c.pontos.every(p => p && str(p.rotulo,150) && num(p.valor) && (p.anterior == null || num(p.anterior))));
 });
}
export const somarDias = (d: string, n: number) => new Date(Date.parse(d+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
export function compararPeriodo(de: string, ate: string) {
 const dias = Math.round((Date.parse(ate)-Date.parse(de))/86400000)+1;
 if (dias === 1) return {de:somarDias(de,-7),ate:somarDias(de,-7)};
 const ultimo = somarDias(ate,1).endsWith("-01");
 if (de.endsWith("-01") && ultimo && de.slice(0,7)===ate.slice(0,7)) {
  const fim = somarDias(de,-1); return {de:fim.slice(0,7)+"-01",ate:fim};
 }
 return {de:somarDias(de,-dias),ate:somarDias(de,-1)};
}
export const variacao = (a: number,b: number) => b > 0 ? (a-b)*100/b : null;

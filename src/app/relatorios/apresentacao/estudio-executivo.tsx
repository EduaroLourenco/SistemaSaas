"use client";
import * as React from "react";
import { ArrowLeft, ArrowRight, Play, X, FileUp, Download, Check } from "lucide-react";
import { PageHeader, PageBody } from "@/components/layout/app-shell";
import { TrocaRoteiro } from "./troca-roteiro";
import { type Cena, type Manifesto, somarDias, validarManifesto } from "@/lib/apresentacoes/contrato";
import { money, moneyShort, pct } from "@/lib/format";
import { ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, Legend } from "recharts";
import "./estudio-executivo.css";
import MotionExecutivo, { contarCapitulos } from "./motion-executivo";

type Edicao={id:string;titulo:string;periodo_inicio:string;periodo_fim:string;criado_em:string;publicado_em:string|null};
const br=(s:string)=>s.slice(0,10).split("-").reverse().join("/");
const fmt=(v:number,u:Cena["unidade"],compact=false)=>u==="BRL"?(compact?moneyShort(v):money(v)):u==="percentual"?pct(v):u==="pp"?v.toLocaleString("pt-BR",{maximumFractionDigits:1})+" p.p.":v.toLocaleString("pt-BR",{maximumFractionDigits:1});
const ontem=()=>somarDias(new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo"}).format(new Date()),-1);
const mesFechado=()=>{const d=ontem();const fim=somarDias(d,1).endsWith("-01")?d:somarDias(d.slice(0,7)+"-01",-1);return {de:fim.slice(0,7)+"-01",ate:fim};};
async function json(r:Response){const j=await r.json().catch(()=>({erro:"Resposta indisponível."}));if(!r.ok)throw new Error(j.erro??"Não foi possível concluir.");return j;}
function baixar(m:Manifesto){
 const url=URL.createObjectURL(new Blob([JSON.stringify(m,null,2)],{type:"application/json"}));
 const a=document.createElement("a");a.href=url;a.download="gerizo-apresentacao-"+m.de+"-"+m.ate+".json";a.click();URL.revokeObjectURL(url);
}
export default function EstudioExecutivo({modo}:{modo:"automatico"|"executivo"}){
 const [datas,setDatas]=React.useState(mesFechado);
 const [m,setM]=React.useState<Manifesto|null>(null);
 const [edicoes,setEdicoes]=React.useState<Edicao[]>([]);
 const [op,setOp]=React.useState("");
 const [erro,setErro]=React.useState("");
 const [ocupado,setOcupado]=React.useState(false);
 const [tela,setTela]=React.useState(false);
 const [rascunho,setRascunho]=React.useState<string|null>(null);
 const [edicaoId,setEdicaoId]=React.useState<string|null>(null);
 const [arquivo,setArquivo]=React.useState<Manifesto|null>(null);
 const [aviso,setAviso]=React.useState("");
 const catalogo=React.useCallback(async()=>{
  const j=await json(await fetch("/api/apresentacoes",{cache:"no-store"}));setEdicoes(j.edicoes);setOp(j.operacao);
 },[]);
 React.useEffect(()=>{if(modo!=="executivo")return;setM(null);setErro("");catalogo().catch(e=>setErro(e.message));},[modo,catalogo]);
 async function tarefa(f:()=>Promise<void>){setOcupado(true);setErro("");setAviso("");try{await f();}catch(e){setErro(e instanceof Error?e.message:"Falha ao concluir.");}finally{setOcupado(false);}}
 function gerar(){return tarefa(async()=>{
  setM(null);setRascunho(null);
  const j=await json(await fetch("/api/apresentacoes?"+new URLSearchParams({modo:"automatico",...datas}),{cache:"no-store"}));
  if(!validarManifesto(j,j.operationId))throw new Error("Roteiro incompatível. Confira os dados.");
  setM(j);
 });}
 function abrir(e:Edicao){return tarefa(async()=>{const j=await json(await fetch("/api/apresentacoes?id="+e.id,{cache:"no-store"}));setM(j.manifesto);setEdicaoId(e.id);setRascunho(j.publicado_em?null:e.id);});}
 function guardar(){if(!arquivo)return;return tarefa(async()=>{
  const j=await json(await fetch("/api/apresentacoes",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(arquivo)}));
  setM(arquivo);setEdicaoId(j.id);setRascunho(j.id);setArquivo(null);setAviso("Rascunho guardado. Não publicado.");await catalogo();
 });}
 function publicar(){if(!rascunho||!window.confirm("Publicar esta versão para os usuários autorizados da operação?"))return;return tarefa(async()=>{
  await json(await fetch("/api/apresentacoes?id="+rascunho,{method:"PATCH"}));setRascunho(null);setAviso("Edição publicada.");await catalogo();
 });}
 return <>
  <PageHeader title={modo==="automatico"?"Resultados estratégicos":"Apresentações executivas"} breadcrumb="Relatórios" actions={<TrocaRoteiro atual={modo==="automatico"?"estrategico":"executivo"}/>}/>
  <PageBody>
   <section className="gx-intro">
    <div><span className="gx-kicker">{modo==="automatico"?"Inteligência comercial":"Edições privadas · por operação"}</span><h2>{modo==="automatico"?"Da evolução à decisão.":"Uma narrativa para cada reunião."}</h2><p>{modo==="automatico"?"Vendas, causas candidatas, produtos e programa vigente. Um roteiro recalculado a partir dos dados disponíveis.":"Apresentações produzidas para a reunião, com narrativa, indicadores e fontes. Abra uma edição para ir à apresentação independente, sem os menus da Gerizo."}</p></div>
    {modo==="automatico"&&<div className="gx-form">
     <div className="gx-presets">{[["Semana",()=>({de:somarDias(ontem(),-6),ate:ontem()})],["Mês fechado",mesFechado],["Black Friday 2026",()=>({de:"2026-11-01",ate:"2026-11-30"})]].map(([l,f])=><button key={String(l)} onClick={()=>setDatas((f as ()=>typeof datas)())}>{String(l)}</button>)}</div>
     <label>De<input type="date" value={datas.de} max={ontem()} onChange={e=>setDatas(d=>({...d,de:e.target.value}))}/></label>
     <label>Até<input type="date" value={datas.ate} max={ontem()} onChange={e=>setDatas(d=>({...d,ate:e.target.value}))}/></label>
     <button className="gx-primary" disabled={ocupado||!datas.de||!datas.ate||datas.de>datas.ate} onClick={gerar}>{ocupado?"Montando roteiro…":"Gerar apresentação automática"}</button>
    </div>}
   </section>
   {erro&&<p role="alert" className="gx-alert">{erro}</p>}{aviso&&<p role="status" className="gx-status">{aviso}</p>}
   {modo==="executivo"&&<section className="gx-library">
    <div className="gx-library-head"><h3>Edições desta operação</h3><label className="gx-import"><FileUp size={16}/> Importar manifesto<input type="file" accept=".json,application/json" disabled={!op||ocupado} onChange={async e=>{const f=e.target.files?.[0];e.target.value="";if(!f)return;setArquivo(null);setErro("");try{if(f.size>1500000)throw Error("Arquivo grande demais.");const j:unknown=JSON.parse(await f.text());if(!validarManifesto(j,op)||j.tipo!=="executiva")throw Error("Manifesto inválido, não executivo ou de outra operação.");setArquivo(j);}catch(e){setErro(e instanceof Error?e.message:"Arquivo inválido.");}}}/></label></div>
    {arquivo&&<div className="gx-edition"><span><b>{arquivo.titulo}</b><small>{arquivo.cenas.length} cenas · pronto para guardar como rascunho</small></span><button className="gx-primary" disabled={ocupado} onClick={guardar}>Guardar rascunho</button><button onClick={()=>setArquivo(null)}>Cancelar</button></div>}
    {!edicoes.length?<p className="gx-empty">Nenhuma edição disponível. As apresentações personalizadas só aparecem após importação e publicação por usuário autorizado.</p>:edicoes.map(e=><div className="gx-edition" key={e.id}><span><b>{e.titulo}</b><small>{br(e.periodo_inicio)} a {br(e.periodo_fim)} · {e.publicado_em?"Publicada":"Rascunho privado"}</small></span><div className="gx-actions"><a className="gx-launch" href={"/apresentar/"+e.id}><Play size={16}/> Apresentar</a><button disabled={ocupado} onClick={()=>abrir(e)}>Detalhes</button></div></div>)}
   </section>}
   {m&&<section className="gx-library">
    <div className="gx-library-head"><div><span className="gx-kicker">{m.empresa} · {br(m.de)}–{br(m.ate)}</span><h3>{m.titulo}</h3></div><div className="gx-actions"><button onClick={()=>baixar(m)}><Download size={16}/> JSON</button>{rascunho&&<button disabled={ocupado} onClick={publicar}><Check size={16}/> Publicar</button>}{m.tipo==="executiva"&&edicaoId?<a className="gx-launch" href={"/apresentar/"+edicaoId}><Play size={16}/> Apresentar</a>:<button className="gx-primary" onClick={()=>setTela(true)}><Play size={16}/> Apresentar</button>}</div></div>
    {m.tipo==="executiva"?<div className="gx-edition"><span><b>{contarCapitulos(m)} capítulos de apresentação</b><small>{m.cenas.length} blocos de dados e evidências · navegação por capítulo</small></span>{edicaoId&&<a className="gx-launch" href={"/apresentar/"+edicaoId}><Play size={16}/> Abrir palco</a>}</div>:<div className="gx-scenes">{m.cenas.map((c,i)=><div key={c.id}><span>{String(i+1).padStart(2,"0")} · {c.capitulo}</span><b>{c.titulo}</b>{c.valor!==undefined&&<strong>{fmt(c.valor,c.unidade)}</strong>}</div>)}</div>}
    {!!m.lacunas.length&&<details className="gx-notes"><summary>Qualidade dos dados · {m.lacunas.length} observações</summary>{m.lacunas.map((l,i)=><p key={i}>{l}</p>)}</details>}
   </section>}
  </PageBody>
  {m&&tela&&(m.tipo==="executiva"?<MotionExecutivo m={m} sair={()=>setTela(false)}/>:<Apresentar m={m} sair={()=>setTela(false)}/>)}
 </>;
}
function Apresentar({m,sair}:{m:Manifesto;sair:()=>void}){
 const [i,setI]=React.useState(0),[p,setP]=React.useState(0),[reduzir,setReduzir]=React.useState(true);
 const dlg=React.useRef<HTMLDialogElement>(null);
 const c=m.cenas[i];
 const passos=React.useMemo(()=>[0,...(c.pontos?.length||c.comparacao?[1]:[]),...(c.evidencia?[2]:[]),...(c.acao?[3]:[])],[c]);
 const fase=passos[p]??0;
 const prox=React.useCallback(()=>{if(p<passos.length-1)setP(p+1);else if(i<m.cenas.length-1){setI(i+1);setP(0);}},[p,passos.length,i,m.cenas.length]);
 const ant=React.useCallback(()=>{if(p>0)setP(p-1);else if(i>0){setI(i-1);setP(0);}},[i,p]);
 React.useEffect(()=>{const d=dlg.current;const anterior=document.activeElement as HTMLElement|null;if(d&&!d.open)d.showModal();const mq=window.matchMedia("(prefers-reduced-motion: reduce)");const atualizar=()=>setReduzir(mq.matches);atualizar();mq.addEventListener("change",atualizar);return()=>{mq.removeEventListener("change",atualizar);d?.close();anterior?.focus();};},[]);
 React.useEffect(()=>{const fn=(e:KeyboardEvent)=>{if(e.target instanceof HTMLButtonElement&&e.key===" ")return;if(e.key==="ArrowRight"||e.key===" "){e.preventDefault();prox();}else if(e.key==="ArrowLeft"){e.preventDefault();ant();}};document.addEventListener("keydown",fn);return()=>document.removeEventListener("keydown",fn);},[prox,ant]);
 // Nome do produto inteiro no eixo; no telefone ele divide a tela com a barra.
 const larguraRotulo=typeof window!=="undefined"&&window.innerWidth<700?150:330;
 const eixo=(v:number)=>fmt(v,c.chartUnit??c.unidade,true);
 const tooltip=(v:unknown)=>typeof v==="number"?fmt(v,c.chartUnit??c.unidade):String(v);
 return <dialog ref={dlg} className="gx-deck" onCancel={e=>{e.preventDefault();sair();}} aria-label={m.titulo}>
  <header><span>{m.empresa} <i/> {m.titulo}</span><span>{br(m.de)} – {br(m.ate)}</span><button onClick={sair} aria-label="Sair"><X size={22}/></button></header>
  <main key={c.id} className="gx-stage">
   <div className="gx-stage-heading"><span className="gx-kicker">{String(i+1).padStart(2,"0")} / {c.capitulo}</span><h1>{c.titulo}</h1></div>
   <div className="gx-stage-value">{c.valor!==undefined&&<strong>{fmt(c.valor,c.unidade)}</strong>}{fase>=1&&c.comparacao&&<p className="gx-reveal">{c.comparacao}</p>}</div>
   {!!c.pontos?.length&&<div className="gx-chart" style={{visibility:fase>=1?"visible":"hidden"}}>
    {fase>=1&&<ResponsiveContainer width="100%" height="100%">
     {c.visual==="linha"?<LineChart data={c.pontos} margin={{top:12,left:16,right:24,bottom:8}}><CartesianGrid vertical={false} strokeDasharray="3 5" opacity={.18}/><XAxis dataKey="rotulo" tick={{fontSize:11}} minTickGap={24}/><YAxis tickFormatter={eixo} width={92} tick={{fontSize:11}}/><Tooltip formatter={tooltip}/>{c.pontos.some(x=>x.anterior!=null)&&<Legend wrapperStyle={{fontSize:12}}/>}{c.pontos.some(x=>x.anterior!=null)&&<Line type="linear" dataKey="anterior" name={c.comparisonLabel??"Referência"} stroke="#87948e" strokeDasharray="4 4" strokeWidth={2} dot={false} isAnimationActive={!reduzir} animationDuration={650}/>}<Line type="linear" dataKey="valor" name={c.seriesLabel??"Realizado"} stroke="var(--gx-accent)" strokeWidth={3} dot={c.pontos.length<8} isAnimationActive={!reduzir} animationDuration={700}/></LineChart>:<BarChart data={c.pontos} layout="vertical" margin={{top:4,left:10,right:30,bottom:5}}><CartesianGrid horizontal={false} opacity={.12}/><XAxis type="number" tickFormatter={eixo} tick={{fontSize:11}}/><YAxis type="category" dataKey="rotulo" width={c.pontos.some(x=>x.rotulo.length>22)?larguraRotulo:110} interval={0} tick={{fontSize:11}}/><ReferenceLine x={0} stroke="currentColor" opacity={.4}/><Tooltip formatter={tooltip}/>{c.pontos.some(x=>x.anterior!=null)&&<Bar dataKey="anterior" name={c.comparisonLabel??"Anterior"} fill="#9ca3af" radius={3} isAnimationActive={!reduzir} animationDuration={650}/>}<Bar dataKey="valor" name={c.seriesLabel??"Realizado"} fill="var(--gx-accent)" radius={3} isAnimationActive={!reduzir} animationDuration={700}/></BarChart>}
    </ResponsiveContainer>}
   </div>}
   <div className="gx-insight">{fase>=2&&c.evidencia&&<p className="gx-reveal">{c.evidencia}</p>}{fase>=3&&c.acao&&<p className="gx-decision gx-reveal"><span>Próxima decisão</span>{c.acao}</p>}</div>
  </main>
  <footer><div className="gx-source"><span>{c.fonte}</span>{c.nota&&<small>{c.nota}</small>}</div><div className="gx-controls"><button onClick={ant} disabled={!i&&!p} aria-label="Anterior"><ArrowLeft size={18}/></button><span>{i+1}/{m.cenas.length} · {p+1}/{passos.length}</span><button onClick={prox} disabled={i===m.cenas.length-1&&p===passos.length-1} aria-label="Próximo"><ArrowRight size={18}/></button></div><div className="gx-progress"><div style={{width:(i+1)/m.cenas.length*100+"%"}}/></div></footer>
 </dialog>;
}

"use client";
import * as React from "react";
import { ArrowLeft, ArrowRight, X, Play, Pause, List, Database, Maximize2 } from "lucide-react";
import type { Cena, Manifesto, Unidade } from "@/lib/apresentacoes/contrato";
import "./motion-executivo.css";

type Capitulo={id:string;nome:string;titulo:string;estilo:"hero"|"trend"|"metrics"|"compare"|"stock"|"agenda"|"close";cenas:Cena[];foco?:string};
const br=(s:string)=>s.slice(0,10).split("-").reverse().join("/");
const fmt=(v:number,u?:Unidade,compact=false)=> {
 if(u==="BRL")return v.toLocaleString("pt-BR",{style:"currency",currency:"BRL",maximumFractionDigits:compact?0:2,minimumFractionDigits:compact?0:2,...(compact&&Math.abs(v)>=100000?{notation:"compact" as const,maximumFractionDigits:1}:{})});
 return v.toLocaleString("pt-BR",{maximumFractionDigits:u==="percentual"||u==="pp"?2:1})+(u==="percentual"?"%":u==="pp"?" p.p.":"");
};
const titleById:Record<string,string>={abertura:"Receita líquida · Mercado Livre",total:"Todos os canais", "historico-mp":"Marketplaces",pedidos:"Pedidos líquidos",trafego:"Visitas","black-day":"Dia da Black Friday","black-week":"Semana da Black Friday",ruptura:"SKUs curva A com anúncios zerados","meta-ml":"Meta Mercado Livre","meta-mp":"Meta marketplaces",metas:"Meta dos canais cadastrados"};
const label=(c:Cena)=>titleById[c.id]??c.titulo;
const value=(c:Cena,v:number)=>fmt(v,c.unidade,c.unidade==="BRL"&&Math.abs(v)>=100000);
const story=(m:Manifesto):Capitulo[]=>{
 const seen=new Set<string>(), result:Capitulo[]=[];
 const pick=(keys:string[])=>keys.flatMap(k=>m.cenas.filter(c=>k.endsWith("*")?c.id.startsWith(k.slice(0,-1)):c.id===k)).filter(c=>{if(seen.has(c.id))return false;seen.add(c.id);return true;});
 const add=(id:string,nome:string,titulo:string,estilo:Capitulo["estilo"],keys:string[],foco?:string)=>{const cenas=pick(keys);if(cenas.length)result.push({id,nome,titulo,estilo,cenas,foco});};
 const abertura=m.cenas.find(c=>c.id==="abertura");
 add("intro","Resultado",abertura?.titulo??"O resultado do período","hero",["abertura","total","historico-mp","motion-gross","motion-cancel","hist-ml"],"abertura");
 add("performance","Performance","O volume por trás da receita","metrics",["trafego","pedidos","motion-conversion","motion-units","motion-ticket","motion-sku-count"],"trafego");
 add("canais","Canais","De onde veio a receita","compare",["canais","motion-accounts"],"canais");
 add("metas","Metas","Quanto avançamos em direção à meta","compare",["meta-ml","meta-mp","metas","meta-geral"],"meta-mp");
 add("black","Black Friday","A semana que definiu o mês","trend",["ritmo","black-day","black-week"],"ritmo");
 add("midia","Mídia","Investimento e retorno de exposição","metrics",["motion-ads","motion-ads-sales","motion-roas","motion-acos"],"motion-ads-sales");
 add("produtos","Produtos","Os produtos que conquistaram volume","compare",["motion-top-revenue","motion-top-units"],"motion-top-revenue");
 add("exposicao","Produtos","Exposição não é necessariamente venda","compare",["motion-product-visits","motion-product-conv"],"motion-product-conv");
 add("movimento","Produtos","O que cresceu. O que precisa voltar.","compare",["growth","fall"],"growth");
 add("estoque","Estoque","Não deixar a demanda escapar","stock",["ruptura","ruptura-top","ruptura-*","baixo"],"ruptura");
 add("campanhas","Promoções do Mercado Livre (API)","Quais promoções do Mercado Livre trouxeram venda?","compare",["motion-campaign-sales","motion-campaign-effect","campanhas","camp-res-*"],"motion-campaign-effect");
 add("flash","Relâmpagos do Mercado Livre (API)","Nem toda janela trouxe a mesma resposta","trend",["flash","flash-alta","flash-baixa"],"flash");
 add("precos","Planilhas processadas na Gerizo","Preço e tarifa das propostas que processamos","compare",["tarifa","motion-prices"],"tarifa");
 add("agenda","Promoções do Mercado Livre (API)","O que já está aceito no Mercado Livre","agenda",["agenda","agenda-*"],"agenda");
 add("gerizo","Criadas na Gerizo","O que foi planejado na Gerizo","agenda",["planejado-*","plano-vazio"]);
 add("close","Decisões","O próximo passo é transformar resultado em continuidade","close",["prioridades","fechamento"]);
 const restantes=m.cenas.filter(c=>!seen.has(c.id));for(let i=0;i<restantes.length;i+=4){const cenas=restantes.slice(i,i+4);result.push({id:"extra-"+i,nome:cenas[0].capitulo,titulo:cenas[0].titulo,estilo:"compare",cenas});}
 return result;
};
export const contarCapitulos=(m:Manifesto)=>story(m).length;
function useReduced(){const [reduced,set]=React.useState(true);React.useEffect(()=>{const mq=window.matchMedia("(prefers-reduced-motion: reduce)");const sync=()=>set(mq.matches);sync();mq.addEventListener("change",sync);return()=>mq.removeEventListener("change",sync);},[]);return reduced;}
function Numero({c,reduced}:{c:Cena;reduced:boolean}){
 const goal=c.valor??0;const [v,set]=React.useState(goal);
 React.useEffect(()=>{if(reduced){set(goal);return;}let raf=0;let start:number|undefined;set(0);const go=(t:number)=>{start??=t;const p=Math.min(1,(t-start)/920);set(goal*(1-Math.pow(1-p,3)));if(p<1)raf=requestAnimationFrame(go);};raf=requestAnimationFrame(go);return()=>cancelAnimationFrame(raf);},[goal,reduced]);
 return <span aria-label={value(c,goal)}>{value(c,v)}{c.id==="motion-roas"?"x":""}</span>;
}
const delay=(n:number)=>({"--delay":Math.min(n,8)*95+"ms"} as React.CSSProperties);
function Kpi({c,reduced,i=0,hero=false}:{c:Cena;reduced:boolean;i?:number;hero?:boolean}){
 if(c.valor===undefined)return null;
 return <div className={"mx-kpi mx-in"+(hero?" mx-big":"")} style={delay(i)}><span className="mx-label">{label(c)}</span><strong><Numero c={c} reduced={reduced}/></strong>{c.comparacao&&<small>{c.comparacao}</small>}</div>;
}
function LineVisual({c}:{c:Cena}){
 const points=c.pontos??[], W=680,H=230,L=12,R=18,T=22,B=32;
 const all=points.flatMap(p=>[p.valor,...(p.anterior!=null?[p.anterior]:[])]);const hi=Math.max(1,...all),lo=Math.min(0,...all);const dx=(i:number)=>L+i*(W-L-R)/Math.max(1,points.length-1);const dy=(v:number)=>T+(hi-v)*(H-T-B)/Math.max(1,hi-lo);
 const path=(key:"valor"|"anterior")=>{let prev=false;return points.map((p,i)=>{const v=p[key];if(v==null){prev=false;return "";}const op=prev?"L":"M";prev=true;return op+dx(i)+" "+dy(v);}).join(" ");};
 const peak=points.reduce((j,p,i)=>p.valor>(points[j]?.valor??-Infinity)?i:j,0);const labels=points.length<=8?points.map((_,i)=>i):[0,Math.floor((points.length-1)/3),Math.floor((points.length-1)*2/3),points.length-1];
 const p=points[peak];const u=c.chartUnit??c.unidade;
 if(!p)return null;
 return <div className="mx-line"><svg viewBox={"0 0 "+W+" "+H} role="img" aria-label={c.titulo}>
 {[0,.25,.5,.75,1].map((t,i)=><line key={i} x1={L} x2={W-R} y1={T+t*(H-T-B)} y2={T+t*(H-T-B)} className="mx-grid"/>)}
 {points.some(p=>p.anterior!=null)&&<path d={path("anterior")} className="mx-line-ref" fill="none"/>}
 <path d={path("valor")} className="mx-line-current" pathLength={1} fill="none"/>
 <circle cx={dx(peak)} cy={dy(p.valor)} r={5} className="mx-peak"/><text x={Math.min(W-100,Math.max(14,dx(peak)-40))} y={Math.max(15,dy(p.valor)-12)} className="mx-peak-text">{fmt(p.valor,u,true)}</text>
 {labels.map(i=><text key={i} x={dx(i)} y={H-7} textAnchor={i===0?"start":i===points.length-1?"end":"middle"} className="mx-axis">{points[i]?.rotulo}</text>)}
 </svg>{points.some(p=>p.anterior!=null)&&<div className="mx-legend"><i/>{c.seriesLabel??"Atual"}<i className="ref"/>{c.comparisonLabel??"Anterior"}</div>}</div>;
}
function Bars({c,limit=8}:{c:Cena;limit?:number}){
 const pts=(c.pontos??[]).slice(0,limit), max=Math.max(1,...pts.flatMap(p=>[Math.abs(p.valor),Math.abs(p.anterior??0)])),u=c.chartUnit??c.unidade;
 const paired=pts.some(p=>p.anterior!=null);
 return <div className="mx-bars">{paired&&<div className="mx-legend"><i/>{c.seriesLabel??"Atual"}<i className="ref"/>{c.comparisonLabel??"Anterior"}</div>}{pts.map((p,i)=><div key={p.rotulo+i} className="mx-bar-row mx-in" style={delay(i+2)}>
 <div className="mx-bar-label"><span title={p.rotulo}>{p.rotulo}</span><b>{fmt(p.valor,u,true)}</b></div>
 <div className="mx-bar-track"><div className={"mx-bar-fill"+(p.valor<0?" negative":"")} style={{width:Math.abs(p.valor)*100/max+"%"}}/></div>
 {p.anterior!=null&&<div className="mx-ref-row"><div className="mx-bar-track ref"><div className="mx-bar-fill ref" style={{width:Math.abs(p.anterior)*100/max+"%"}}/></div><small>{fmt(p.anterior,u,true)}</small></div>}
 </div>)}{(c.pontos?.length??0)>limit&&<small className="mx-muted">+{(c.pontos?.length??0)-limit} registros em Dados</small>}</div>;
}
function Chart({c,i=0,limit=8}:{c:Cena;i?:number;limit?:number}){
 return <section className="mx-chart-panel mx-in" style={delay(i)}><div className="mx-chart-title">{c.titulo}</div>{c.visual==="linha"?<LineVisual c={c}/>:<Bars c={c} limit={limit}/>}</section>;
}
function Ring({c,i,reduced}:{c:Cena;i:number;reduced:boolean}){
 const v=c.valor??0,percent=Math.max(0,Math.min(100,v));
 return <div className="mx-ring-item mx-in" style={delay(i)}><div className="mx-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="43" className="mx-ring-track"/><circle cx="50" cy="50" r="43" className="mx-ring-value" pathLength={100} strokeDasharray={percent+" 100"} transform="rotate(-90 50 50)"/></svg><strong><Numero c={c} reduced={reduced}/></strong></div><div><b>{label(c)}</b><small>{c.comparacao}</small></div></div>;
}
function Insight({c}:{c?:Cena}){return c?.evidencia?<div className="mx-insight mx-in" style={delay(8)}><span className="mx-label">Leitura</span><p>{c.evidencia}</p></div>:null;}
function Conteudo({ch,reduced}:{ch:Capitulo;reduced:boolean}){
 const cs=ch.cenas,main=cs.find(c=>c.id===ch.foco)??cs[0],charts=cs.filter(c=>c.pontos?.length),kpis=cs.filter(c=>c.valor!==undefined);
 if(ch.estilo==="hero"){
  const chart=cs.find(c=>c.id==="hist-ml");return <><div className="mx-hero-grid"><div className="mx-hero-number"><Kpi c={main} reduced={reduced} hero/><div className="mx-hero-sub">{cs.filter(c=>["total","historico-mp"].includes(c.id)).map((c,i)=><Kpi key={c.id} c={c} reduced={reduced} i={i+2}/>)}</div></div>{chart&&<Chart c={chart} i={3}/>}</div><div className="mx-bottom-kpis">{cs.filter(c=>["motion-gross","motion-cancel"].includes(c.id)).map((c,i)=><Kpi key={c.id} c={c} reduced={reduced} i={i+4}/>)}</div><Insight c={main}/></>;
 }
 if(ch.id==="metas")return <><div className="mx-goal-grid">{kpis.map((c,i)=><Ring key={c.id} c={c} i={i} reduced={reduced}/>)}</div>{charts.length>0&&<div className="mx-chart-grid">{charts.map((c,i)=><Chart key={c.id} c={c} i={i+3}/>)}</div>}<Insight c={main}/></>;
 if(ch.id==="performance"){
 const get=(id:string)=>cs.find(c=>c.id===id);const steps=[get("trafego"),get("pedidos"),get("motion-units")].filter((c):c is Cena=>!!c);const supporting=[get("motion-conversion"),get("motion-ticket"),get("motion-sku-count")].filter((c):c is Cena=>!!c);return <><div className="mx-flow">{steps.map((c,i)=><div key={c.id} className="mx-flow-item mx-in" style={delay(i*2)}><span className="mx-flow-step">0{i+1}</span><Kpi c={c} reduced={reduced}/>{i<steps.length-1&&<div className="mx-flow-arrow" aria-hidden="true">→</div>}</div>)}</div><div className="mx-flow-support">{supporting.map((c,i)=><Kpi key={c.id} c={c} reduced={reduced} i={i+5}/>)}</div><Insight c={main}/></>;
 }
 if(ch.estilo==="metrics")return <><div className="mx-metrics-grid">{kpis.map((c,i)=><Kpi key={c.id} c={c} reduced={reduced} i={i}/>)}</div><Insight c={main}/></>;
 if(ch.estilo==="trend"){
  const big=charts.find(c=>c.id===ch.foco)??charts[0];return <><div className="mx-trend-layout">{big&&<Chart c={big} i={1}/>}<div className="mx-trend-aside">{kpis.filter(c=>c.id!==big?.id).slice(0,3).map((c,i)=><Kpi key={c.id} c={c} reduced={reduced} i={i+2}/>)}{big?.valor!==undefined&&<Kpi c={big} reduced={reduced} i={2}/>}</div></div>{ch.id==="flash"&&<div className="mx-chart-grid">{charts.filter(c=>c!==big).slice(0,2).map((c,i)=><Chart key={c.id} c={c} i={i+4} limit={4}/>)}</div>}<Insight c={main}/></>;
 }
 if(ch.estilo==="stock"){
  const cases=cs.filter(c=>/^ruptura-\d+$/.test(c.id));return <><div className="mx-stock-grid"><div className="mx-stock-focus">{main.valor!==undefined&&<Kpi c={main} reduced={reduced} hero/>}<Insight c={main}/><div className="mx-stock-cases">{cases.slice(0,4).map((c,i)=><div className="mx-stock-case mx-in" style={delay(i+3)} key={c.id}><div><b>{c.titulo}</b><strong>{c.valor!==undefined?fmt(c.valor,c.unidade,true):"—"}</strong></div><small>{c.evidencia}</small>{c.pontos?.length?<div className="mx-mini-bars">{c.pontos.map((p,j)=><div key={j}><span>{p.rotulo}</span><i style={{width:Math.max(0,p.valor)/Math.max(1,...c.pontos!.map(q=>q.valor))*100+"%"}}/><b>{fmt(p.valor,c.unidade,true)}</b></div>)}</div>:null}</div>)}</div></div><div>{charts.filter(c=>c.id==="ruptura-top"||c.id==="baixo").map((c,i)=><Chart key={c.id} c={c} i={i+2} limit={6}/>)}</div></div></>;
 }
 if(ch.estilo==="agenda"){
  const agenda=cs.filter(c=>/^agenda-\d+$/.test(c.id)||c.id.startsWith("planejado-"));return <><div className="mx-agenda-layout">{charts[0]&&<Chart c={charts[0]} i={1} limit={7}/>}<div className="mx-agenda-list">{(agenda.length?agenda:cs.filter(c=>!c.pontos?.length)).slice(0,7).map((c,i)=><div key={c.id} className="mx-agenda-row mx-in" style={delay(i+2)}><span className="mx-agenda-dot"/><div><b>{c.titulo}</b><small>{c.comparacao??c.evidencia}</small></div>{c.valor!==undefined&&<strong>{fmt(c.valor,c.unidade,true)}</strong>}</div>)}</div></div><Insight c={cs.find(c=>c.id==="plano-vazio")??main}/></>;
 }
 if(ch.estilo==="close")return <div className="mx-close"><span className="mx-label">Direção para o próximo ciclo</span><h2 className="mx-in">{main.titulo}</h2><div className="mx-close-priorities">{(main.evidencia??"").split(";").filter(Boolean).map((t,i)=><div className="mx-in" style={delay(i+2)} key={i}><span>0{i+1}</span><p>{t.trim().replace(/^./,s=>s.toUpperCase())}</p></div>)}</div>{main.acao&&<div className="mx-close-action mx-in" style={delay(5)}>{main.acao}</div>}</div>;
 return <><div className="mx-chart-grid">{charts.slice(0,3).map((c,i)=><Chart key={c.id} c={c} i={i+1} limit={charts.length>2?5:8}/>)}</div>{kpis.length>0&&<div className="mx-bottom-kpis">{kpis.slice(0,4).map((c,i)=><Kpi key={c.id} c={c} reduced={reduced} i={i+3}/>)}</div>}<Insight c={main}/></>;
}
export default function MotionExecutivo({m,sair,standalone=false}:{m:Manifesto;sair:()=>void;standalone?:boolean}){
 const caps=React.useMemo(()=>story(m),[m]);const [idx,setIdx]=React.useState(0),[auto,setAuto]=React.useState(false),[drawer,setDrawer]=React.useState<"nav"|"data"|null>(null);
 const reduced=useReduced(),dlg=React.useRef<HTMLDialogElement>(null),root=React.useRef<HTMLDivElement>(null);const stage=React.useRef<HTMLDivElement>(null);const ch=caps[idx];
 const next=React.useCallback(()=>setIdx(i=>Math.min(i+1,caps.length-1)),[caps.length]);
 const prev=React.useCallback(()=>setIdx(i=>Math.max(0,i-1)),[]);
 React.useEffect(()=>{const d=dlg.current,old=document.activeElement as HTMLElement|null;if(!standalone&&d&&!d.open)d.showModal();return()=>{d?.close();old?.focus();};},[standalone]);
 React.useEffect(()=>{stage.current?.scrollTo({top:0});setDrawer(null);},[idx]);
 React.useEffect(()=>{if(!auto||drawer||idx>=caps.length-1)return;const id=window.setTimeout(next,13000);return()=>clearTimeout(id);},[auto,drawer,idx,caps.length,next]);
 React.useEffect(()=>{if(idx===caps.length-1)setAuto(false);},[idx,caps.length]);
 React.useEffect(()=>{const on=(e:KeyboardEvent)=>{if(e.target instanceof HTMLButtonElement&&e.key===" ")return;if(e.key==="ArrowRight"||e.key===" "){e.preventDefault();next();}if(e.key==="ArrowLeft"){e.preventDefault();prev();}};document.addEventListener("keydown",on);return()=>document.removeEventListener("keydown",on);},[next,prev]);
 const dark=["intro","black","flash","close"].includes(ch.id),warning=ch.id==="estoque";
 const cls="mx-deck"+(dark?" dark":"")+(warning?" warning":"");
 const interior=<>
 <header className="mx-header"><div className="mx-brand"><span className="mx-brand-mark"/>{m.empresa}</div><span className="mx-period">{m.titulo} <i/> {br(m.de)} — {br(m.ate)}</span><div className="mx-header-actions"><button aria-label="Capítulos" title="Capítulos" onClick={()=>setDrawer(d=>d==="nav"?null:"nav")}><List size={19}/></button><button aria-label="Dados e fontes" title="Dados e fontes" onClick={()=>setDrawer(d=>d==="data"?null:"data")}><Database size={18}/></button><button aria-label="Tela cheia" title="Tela cheia" onClick={()=>{if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});else (standalone?root.current:dlg.current)?.requestFullscreen?.().catch(()=>{});}}><Maximize2 size={17}/></button><button aria-label="Fechar" onClick={sair}><X size={22}/></button></div></header>
 <div className="mx-stage-scroll" ref={stage}><main key={ch.id} className={"mx-stage mx-"+ch.estilo}><div className="mx-title mx-in"><div className="mx-eyebrow"><span>{String(idx+1).padStart(2,"0")}</span><i/>{ch.nome}</div><h1>{ch.titulo}</h1></div><Conteudo ch={ch} reduced={reduced}/></main></div>
 {drawer&&<aside className="mx-drawer"><div className="mx-drawer-head"><b>{drawer==="nav"?"Capítulos":"Dados e fontes deste capítulo"}</b><button aria-label="Fechar painel" onClick={()=>setDrawer(null)}><X size={18}/></button></div>{drawer==="nav"?caps.map((c,i)=><button className="mx-nav-item" key={c.id} aria-current={idx===i?"step":undefined} onClick={()=>setIdx(i)}><span>{String(i+1).padStart(2,"0")}</span>{c.nome} · {c.titulo}</button>):<>{ch.cenas.map(c=><section className="mx-detail" key={c.id}><b>{c.titulo}</b>{c.valor!==undefined&&<strong>{fmt(c.valor,c.unidade)}</strong>}<p>{c.comparacao}</p><p>{c.evidencia}</p><p>{c.acao}</p>{c.pontos?.length?<table><thead><tr><th>Indicador</th><th>{c.seriesLabel??"Atual"}</th>{c.pontos.some(p=>p.anterior!=null)&&<th>{c.comparisonLabel??"Anterior"}</th>}</tr></thead><tbody>{c.pontos.map((p,i)=><tr key={i}><td>{p.rotulo}</td><td>{fmt(p.valor,c.chartUnit??c.unidade)}</td>{c.pontos!.some(q=>q.anterior!=null)&&<td>{p.anterior==null?"—":fmt(p.anterior,c.chartUnit??c.unidade)}</td>}</tr>)}</tbody></table>:null}<small>{c.fonte} · {c.nota}</small></section>)}<section className="mx-detail"><b>Limitações</b>{m.lacunas.map((l,i)=><p key={i}>{l}</p>)}<small>Consulta: {new Date(m.asOf).toLocaleString("pt-BR")}</small></section></>}</aside>}
 <footer className="mx-footer"><div className="mx-chapter-progress">{caps.map((c,i)=><button title={c.nome} aria-label={"Capítulo "+(i+1)+": "+c.nome} className={i===idx?"active":i<idx?"done":""} key={c.id} onClick={()=>setIdx(i)}/>)}</div><div className="mx-footer-line"><span>GERIZO / INTELIGÊNCIA COMERCIAL</span><div className="mx-controls"><button aria-label="Anterior" disabled={idx===0} onClick={prev}><ArrowLeft size={20}/></button><span>{String(idx+1).padStart(2,"0")} / {String(caps.length).padStart(2,"0")}</span><button aria-label={auto?"Pausar avanço automático":"Ativar avanço automático"} title={auto?"Pausar":"Avanço automático"} onClick={()=>setAuto(a=>!a)}>{auto?<Pause size={18}/>:<Play size={18}/>}</button><button aria-label="Próximo" disabled={idx===caps.length-1} onClick={next}><ArrowRight size={20}/></button></div></div></footer>
 </>;
 return standalone?<div ref={root} className={cls} role="region" aria-label={m.titulo}>{interior}</div>:<dialog className={cls} ref={dlg} onCancel={e=>{e.preventDefault();sair();}} aria-label={m.titulo}>{interior}</dialog>;
}

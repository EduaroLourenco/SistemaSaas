import "server-only";
import { clienteServidor } from "@/lib/supabase/servidor";
import { operacaoPadrao } from "./operacao";
import { carregarBaseVendas } from "./vendas";
import { carregarQueda, serieDaQueda } from "./queda";
import { carregarResultadosPlanejamento } from "./planejamento-resultados";
import { carregarAcompanhamento } from "./acompanhamento";
import { carregarPlanejamentoComercial } from "./planejamento";
import { carregarPlanejamento } from "./metas-planejamento";
import { compararPeriodo, somarDias, variacao, type Cena, type Manifesto } from "@/lib/apresentacoes/contrato";
import { EFEITO_MAXIMO, rotuloSku } from "@/lib/apresentacoes/clareza";
import { money, pct, delta } from "@/lib/format";
import { paginar } from "./paginar";

const fmt = (d: string) => d.slice(0,10).split("-").reverse().join("/");
const mudou = (a: number,b: number) => { const v=variacao(a,b); return v == null ? "Sem base anterior para percentual" : delta(v) + " · " + money(a-b) + " de diferença"; };
const cur = (s: string) => s.slice(0,7);
const mes = (s: string) => s.slice(5,7)+"/"+s.slice(0,4);

export async function gerarApresentacao(de: string, ate: string): Promise<Manifesto> {
 const op = await operacaoPadrao();
 if (!op) throw new Error("Escolha uma operação.");
 const ant = compararPeriodo(de,ate);
 const hoje = new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo"}).format(new Date());
 const sb = await clienteServidor();
 const lacunas: string[] = [];
 const seguro = async <T,>(nome: string, f: () => Promise<T>): Promise<T|null> => {
  try { return await f(); } catch { lacunas.push(nome + ": leitura indisponível."); return null; }
 };
 const canalR = await sb.from("canais").select("id,nome,codigo").eq("operacao_id",op.id);
 if (canalR.error) throw new Error("Não foi possível identificar os canais da operação.");
 const canais = (canalR.data ?? []) as {id:string;nome:string;codigo:string}[];
 const ml = canais.find(c=>c.codigo==="mercado_livre");
 const [base, queda, resultados, acompanhamento, plano, metas, agendaItens] = await Promise.all([
  seguro("Vendas",carregarBaseVendas),
  ml ? seguro("Produtos Mercado Livre",()=>carregarQueda({de,ate,deAnt:ant.de,ateAnt:ant.ate,nivel:"produto",canais:ml.id})) : Promise.resolve(null),
  seguro("Resultados de ações e promoções",carregarResultadosPlanejamento),
  ml ? seguro("Preço e diagnóstico Mercado Livre",()=>carregarAcompanhamento(de,ate,ant)) : Promise.resolve(null),
  seguro("Planejamento vigente",carregarPlanejamentoComercial),
  seguro("Metas",async()=>{
   const meses:string[]=[]; for(let d=de.slice(0,7)+"-01";d<=ate;){meses.push(d);const [y,m]=d.split("-").map(Number);d=new Date(Date.UTC(y,m,1)).toISOString().slice(0,10);}
   return Promise.all(meses.map(d=>carregarPlanejamento(Number(d.slice(0,4)),Number(d.slice(5,7)))));
  }),
  seguro("Itens de promoção",()=>paginar(()=>sb.from("promocao_canal_itens").select("id,promocao_id,codigo_externo,status,inicio,fim,preco_promocional,promocoes_canal!inner(codigo,nome,tipo,conta_canal_id,inicio,fim,lido_em)").eq("operacao_id",op.id).in("status",["pending","started"]).order("id")))
 ]);
 const cenas:Cena[]=[];
 const add = (c:Cena)=>{ if(cenas.length<85)cenas.push(c); };
 const linhas=base?.linhas??[];
 const rec=(a:string,b:string)=>linhas.filter(l=>l.data>=a&&l.data<=b);
 const atual=rec(de,ate), antes=rec(ant.de,ant.ate);
 // A base já vem sem os cancelados (vendas.ts): não tirar de novo.
 const liquida=(ls:typeof linhas)=>ls.reduce((s,l)=>s+l.receita,0);
 const bruto=(ls:typeof linhas)=>ls.reduce((s,l)=>s+l.receita+l.cancelado,0);
 const pedidos=(ls:typeof linhas)=>ls.reduce((s,l)=>s+l.pedidos,0);
 const a=liquida(atual), b=liquida(antes);
 const cobertura = new Set(atual.map(l=>l.data)).size;
 const dias = Math.round((Date.parse(ate)-Date.parse(de))/86400000)+1;
 if(cobertura<dias)lacunas.push("Vendas: há registros em "+cobertura+" de "+dias+" dias; ausência de registro não comprova zero venda.");
 if(!antes.length)lacunas.push("Vendas: período anterior sem registros.");
 const diasAnt=Math.round((Date.parse(ant.ate)-Date.parse(ant.de))/86400000)+1;
 const comparavel=cobertura===dias&&new Set(antes.map(l=>l.data)).size===diasAnt;
 if(antes.length&&!comparavel)lacunas.push("Comparação parcial: faltam registros em dias do recorte ou da referência.");
 if(atual.length){
  add({id:"receita",capitulo:"Resultado",titulo:comparavel&&b>0?"Vendemos "+money(a)+": "+delta(variacao(a,b)!)+" sobre o período anterior":"Vendemos "+money(a)+" no período",valor:a,unidade:"BRL",comparacao:comparavel?mudou(a,b):"Comparação incompleta ou indisponível",pontos:[...(antes.length?[{rotulo:fmt(ant.de)+"–"+fmt(ant.ate),valor:b}]:[]),{rotulo:fmt(de)+"–"+fmt(ate),valor:a}],visual:"barras",evidencia:"Receita bruta "+money(bruto(atual))+" · cancelada "+money(bruto(atual)-a)+" · "+pedidos(atual).toLocaleString("pt-BR")+" pedidos líquidos.",fonte:"Vendas diárias, sem cancelados",nota:"Receita líquida de cancelamentos; não representa recebimento nem lucro."});
  const hist=linhas.filter(l=>l.data>=somarDias(de,-150)&&l.data<=ate);
  const meses=[...new Set(hist.map(l=>cur(l.data)))].sort();
  add({id:"historico",capitulo:"Evolução",titulo:"A trajetória das vendas",unidade:"BRL",visual:"linha",pontos:meses.map(m=>({rotulo:mes(m+"-01"),valor:liquida(hist.filter(l=>cur(l.data)===m))})),evidencia:"Histórico disponível no intervalo de até cinco meses anteriores; meses parciais não são comparáveis a meses completos.",fonte:"Vendas diárias, sem cancelados",nota:"Última data com registro: "+fmt(atual.map(l=>l.data).sort().at(-1)!)});
  const ids=[...new Set([...atual,...antes].map(l=>l.canalReal??l.canalId))];
  const porCanal=ids.map(id=>{const fil=(ls:typeof linhas)=>ls.filter(l=>(l.canalReal??l.canalId)===id);return {id,nome:canais.find(c=>c.id===id)?.nome??fil(atual)[0]?.canal??fil(antes)[0]?.canal??id,valor:liquida(fil(atual)),anterior:liquida(fil(antes))};}).sort((x,y)=>y.valor-x.valor);
  if(porCanal.length)add({id:"canais",capitulo:"Canais",titulo:a>0?porCanal[0].nome+" trouxe "+pct(porCanal[0].valor*100/a)+" da receita":"De onde veio o resultado",unidade:"BRL",visual:"barras",seriesLabel:"Período atual",comparisonLabel:"Período anterior",pontos:porCanal.slice(0,12).map(c=>({rotulo:c.nome,valor:c.valor,anterior:antes.length?c.anterior:null})),evidencia:"Maior receita: "+porCanal[0].nome+" · "+money(porCanal[0].valor),fonte:"Vendas diárias, sem cancelados"});
  // Por conta: cada conta do Mercado Livre e cada um dos demais canais, separados.
  const contas=[...new Set([...atual,...antes].map(l=>l.canal))].map(nome=>{const fa=atual.filter(l=>l.canal===nome),fb=antes.filter(l=>l.canal===nome);return {nome,ls:fa,valor:liquida(fa),anterior:liquida(fb),pedidos:pedidos(fa),visitas:fa.reduce((t,l)=>t+l.visitas,0)};}).sort((x,y)=>y.valor-x.valor);
  if(contas.length>porCanal.length)add({id:"contas",capitulo:"Canais",titulo:"Cada conta, separada",unidade:"BRL",visual:"barras",seriesLabel:"Período atual",comparisonLabel:"Período anterior",pontos:contas.slice(0,12).map(c=>({rotulo:c.nome.slice(0,150),valor:c.valor,anterior:antes.length?c.anterior:null})),evidencia:"As contas do Mercado Livre aparecem uma a uma; os demais canais, inteiros.",fonte:"Vendas diárias, sem cancelados"});
  for(const [i,c] of contas.filter(c=>c.valor>0).slice(0,8).entries()){
   const ds=[...new Set(c.ls.map(l=>l.data))].sort();
   add({id:"conta-"+i,capitulo:"Por conta e canal",titulo:c.nome.slice(0,160),valor:c.valor,unidade:"BRL",comparacao:comparavel?mudou(c.valor,c.anterior):"Comparação incompleta ou indisponível",...(ds.length>1?{visual:"linha" as const,pontos:ds.slice(-120).map(d=>({rotulo:fmt(d).slice(0,5),valor:liquida(c.ls.filter(l=>l.data===d))}))}:{}),evidencia:c.pedidos.toLocaleString("pt-BR")+(c.pedidos===1?" pedido":" pedidos")+(c.pedidos>0?" · ticket médio "+money(c.valor/c.pedidos):"")+(c.visitas>0?" · "+c.visitas.toLocaleString("pt-BR")+" visitas":"")+(a>0?" · "+pct(c.valor*100/a)+" da receita":"")+".",fonte:"Vendas diárias, sem cancelados"});
  }
  if(ml){const m=porCanal.find(c=>c.id===ml.id);if(m)add({id:"meli",capitulo:"Mercado Livre",titulo:"Mercado Livre em foco",valor:m.valor,unidade:"BRL",comparacao:comparavel?mudou(m.valor,m.anterior):"Comparação incompleta ou indisponível",evidencia:a>0?pct(m.valor*100/a)+" da receita líquida registrada no período.":undefined,fonte:"Vendas diárias, sem cancelados"});}
  const ds=[...new Set(atual.map(l=>l.data))].sort();
  if(ds.length>1)add({id:"ritmo",capitulo:"Evolução",titulo:"Como o período se desenvolveu",unidade:"BRL",visual:"linha",pontos:ds.slice(-120).map(d=>({rotulo:fmt(d).slice(0,5),valor:liquida(atual.filter(l=>l.data===d))})),fonte:"Vendas diárias, sem cancelados",nota:"Somente dias com registros; lacunas não são zeros."});
  if(de<="2026-11-27"&&ate>="2026-11-27"){
   for(const [id,titulo,d,f,pa,pf] of [["bf-dia","O dia da Black Friday","2026-11-27","2026-11-27","2026-11-20","2026-11-20"],["bf-semana","A semana da Black Friday","2026-11-23","2026-11-29","2026-11-16","2026-11-22"]]){
    if(d<de||f>ate)continue;const x=rec(d,f),y=rec(pa,pf);if(!x.length)continue;
    add({id,capitulo:"Black Friday",titulo,valor:liquida(x),unidade:"BRL",comparacao:y.length?mudou(liquida(x),liquida(y)):"Sem base comparável",visual:"barras",pontos:[...(y.length?[{rotulo:fmt(pa)+"–"+fmt(pf),valor:liquida(y)}]:[]),{rotulo:fmt(d)+"–"+fmt(f),valor:liquida(x)}],fonte:"Vendas diárias, períodos equivalentes"});
   }
  }
  if(metas?.length){
   const alvo = metas.flatMap(m=>m.dias).filter(d=>d.data>=de&&d.data<=ate).reduce((s,d)=>s+d.meta,0);
   const configurados = new Set(metas.flatMap(m=>m.canais.filter(c=>c.metaAtual!=null).map(c=>c.id)));
   const realizados = liquida(atual.filter(l=>l.canalReal&&metas.some(m=>m.ano===Number(l.data.slice(0,4))&&m.mes===Number(l.data.slice(5,7))&&m.canais.some(c=>c.id===l.canalReal&&c.metaAtual!=null))));
   if(alvo>0&&configurados.size) add({id:"metas",capitulo:"Meta",titulo:"Avanço sobre a meta cadastrada",valor:realizados*100/alvo,unidade:"percentual",comparacao:money(realizados)+" de "+money(alvo),evidencia:"Diferença para o alvo: "+money(alvo-realizados)+". Apenas canais com meta cadastrada; conferir cobertura e escopo.",fonte:"Metas e vendas diárias"});
   else lacunas.push("Nenhuma meta utilizável cadastrada para este recorte.");
  }
 } else lacunas.push("Não há vendas registradas no período; resultado não calculado.");
 if(queda && !queda.vazio){
  const produtos=queda.linhas.filter(l=>l.agora.receita>0||l.antes.receita>0);
  const top=[...produtos].sort((x,y)=>y.delta-x.delta).filter(l=>l.delta>0).slice(0,6);
  const baixas=[...produtos].sort((x,y)=>x.delta-y.delta).filter(l=>l.delta<0).slice(0,6);
  for(const [id,titulo,ls] of [["altas","Os produtos que mais subiram",top],["baixas","Os produtos que mais caíram",baixas]] as const)if(ls.length)add({id,capitulo:"Produtos",titulo,unidade:"BRL",visual:"barras",pontos:ls.map(l=>({rotulo:rotuloSku(l.sku||l.codigo,l.titulo),valor:l.delta})),evidencia:"Maior movimento: "+ls[0].titulo.slice(0,200)+".",fonte:"Pedidos do Mercado Livre"});
  // Curva ABC pelo faturamento atual; incluir o produto que cruza 80%.
  let acumulado=0;const total=produtos.reduce((s,l)=>s+Math.max(0,l.agora.receita),0);
  const curvaA=new Set<string>();
  for(const l of [...produtos].sort((x,y)=>y.agora.receita-x.agora.receita)){if(total>0&&acumulado/total<.8&&l.agora.receita>0)curvaA.add(l.chave);acumulado+=Math.max(0,l.agora.receita);}
  const risco=produtos.filter(l=>!l.sobEncomenda&&(l.estoqueAtual===0||l.diasSemEstoque>0)).sort((x,y)=>Number(curvaA.has(y.chave))-Number(curvaA.has(x.chave))||Math.max(y.agora.receita,y.antes.receita)-Math.max(x.agora.receita,x.antes.receita));
  if(risco.length)add({id:"estoque",capitulo:"Estoque",titulo:risco.length+" produtos vendiam e ficaram sem estoque",unidade:"BRL",visual:"barras",pontos:risco.slice(0,8).map(l=>({rotulo:rotuloSku(l.sku||l.codigo,l.titulo)+(curvaA.has(l.chave)?" (A)":""),valor:l.agora.receita})),evidencia:risco.length+" produtos em risco; "+risco.filter(l=>curvaA.has(l.chave)).length+" da curva A com saldo atual zero ou registro de dias sem estoque.",acao:"Validar saldo por origem e priorizar reposição dos produtos de maior receita.",fonte:"Pedidos e estoque do anúncio",nota:"Barras = receita do período em R$ (não perda estimada). Saldo atual e ruptura histórica são sinais distintos.",});
  const detalhes=risco.slice(0,5);
  const series=await Promise.all(detalhes.map(l=>seguro("Histórico SKU "+l.sku,()=>serieDaQueda(l.chave,de,ate,ml?.id))));
  for(const [i,l] of detalhes.entries()){
   const s=series[i]??[];const zero=s.find(d=>d.estoque===0);
   add({id:"ruptura-"+i,capitulo:"Estoque",titulo:rotuloSku(l.sku||l.codigo,l.titulo,130)+(curvaA.has(l.chave)?" · curva A":""),valor:l.agora.receita,unidade:"BRL",comparacao:mudou(l.agora.receita,l.antes.receita),visual:"linha",pontos:s.slice(-120).map(d=>({rotulo:fmt(d.data).slice(0,5),valor:d.receita})),evidencia:(l.estoqueAtual===0?"Saldo atual zero.":l.estoqueAtual==null?"Saldo atual não confirmado.":"Saldo atual "+l.estoqueAtual+".")+" "+(zero?"Primeiro dia observado sem estoque: "+fmt(zero.data)+".":"Sem data de ruptura comprovada."),acao:"Conferir reposição e acompanhar recuperação após disponibilidade.",fonte:"Pedidos e histórico de estoque"});
  }
  const coberturaEst=produtos.filter(l=>!l.sobEncomenda&&l.estoqueAtual!=null&&l.estoqueAtual>0&&l.agora.unidades>0&&l.estoqueAtual/(l.agora.unidades/dias)<=7).sort((x,y)=>y.agora.receita-x.agora.receita);
  if(coberturaEst.length)add({id:"cobertura",capitulo:"Estoque",titulo:"Produtos que podem acabar em até 7 dias",unidade:"numero",visual:"barras",pontos:coberturaEst.slice(0,8).map(l=>({rotulo:rotuloSku(l.sku||l.codigo,l.titulo),valor:Number((l.estoqueAtual!/(l.agora.unidades/dias)).toFixed(1))})),acao:"Validar disponibilidade antes das próximas campanhas.",fonte:"saldo atual ÷ ritmo médio diário de unidades",nota:"Estimativa em dias; não é previsão garantida. Não soma saldos compartilhados."});
 }
 if(resultados){
  if(resultados.aviso)lacunas.push("Resultados: "+resultados.aviso.slice(0,450));
  // API do Mercado Livre e planilha processada aqui nunca na mesma conta: cada origem no seu capítulo.
  const cruzam=resultados.promocoes.filter(p=>p.processadaEm.slice(0,10)<=ate&&somarDias(p.processadaEm.slice(0,10),Math.max(0,p.dias-1))>=de);
  for(const [id,capitulo,promos,fonte] of [
   ["meli","Promoções do Mercado Livre (API)",cruzam.filter(p=>p.origem==="Meli"),"API do Mercado Livre e pedidos"],
   ["planilha","Planilhas processadas na Gerizo",cruzam.filter(p=>p.origem!=="Meli"),"Planilhas processadas e pedidos"],
  ] as const){
   const pontos=promos.filter(p=>p.efeito!=null&&Math.abs(p.efeito)<=EFEITO_MAXIMO).sort((x,y)=>y.efeito!-x.efeito!);
   const vale=(p:(typeof promos)[number])=>p.efeito==null||Math.abs(p.efeito)<=EFEITO_MAXIMO;
   const nome=(p:(typeof promos)[number])=>p.origem==="Meli"?p.nome:p.nome.slice(0,130)+" · "+fmt(p.processadaEm).slice(0,5);
   const certo=promos.filter(p=>vale(p)&&p.veredito==="deu certo").length,errado=promos.filter(p=>vale(p)&&p.veredito==="não deu certo").length;
   if(promos.length)add({id:"promos-"+id,capitulo,titulo:certo+errado?promos.length+" no período: "+certo+" deram certo, "+errado+" não":promos.length+" no período, ainda sem resultado medido",unidade:"pp",...(pontos.length?{visual:"barras" as const,pontos:(pontos.length>10?[...pontos.slice(0,5),...pontos.slice(-5)]:pontos).map(p=>({rotulo:nome(p).slice(0,150),valor:Number(p.efeito!.toFixed(1))}))}:{}),evidencia:"Barra = quanto quem entrou cresceu a mais (ou a menos) que o grupo de comparação, em pontos."+(promos.some(p=>p.efeito!=null&&Math.abs(p.efeito)>EFEITO_MAXIMO)?" Fora do gráfico: campanhas que vendiam pouco demais antes.":""),fonte});
   for(const [i,p] of [...promos].sort((x,y)=>y.receitaParticipantes.agora-x.receitaParticipantes.agora).slice(0,id==="meli"?8:5).entries()){
    const pequena=p.efeito!=null&&Math.abs(p.efeito)>EFEITO_MAXIMO;
    add({id:"promo-"+id+"-"+i,capitulo,titulo:nome(p).slice(0,160),valor:p.receitaParticipantes.agora,unidade:"BRL",comparacao:p.efeito==null?"Ainda sem comparação":pequena?"Vendia pouco antes: não dá para concluir":(p.efeito>0?"+":"−")+Math.abs(Math.round(p.efeito))+" pontos contra "+(p.controle==="fora da campanha"?"quem ficou de fora":"o resto do Mercado Livre"),visual:"barras",pontos:[{rotulo:"Antes",valor:p.receitaParticipantes.antes},{rotulo:"Durante",valor:p.receitaParticipantes.agora}],evidencia:p.participam+" anúncios · "+(pequena?"sem conclusão":p.veredito)+(p.anuncios[0]?.titulo?" · mais vendeu: "+p.anuncios[0].titulo.slice(0,150):""),fonte,nota:"Janela da própria promoção. Não somar campanhas: o mesmo anúncio pode estar em mais de uma."});
   }
  }
  const acoes=resultados.linhas.filter(l=>l.inicio<=ate&&l.fim>=de&&l.feito.status!=="Rascunho");
  for(const [i,l] of acoes.filter(l=>l.efeito!=null||l.atual!=null).sort((x,y)=>Math.abs(y.efeito??y.crescimento??0)-Math.abs(x.efeito??x.crescimento??0)).slice(0,8).entries()){
   add({id:"acao-"+i,capitulo:"Criadas na Gerizo",titulo:l.titulo.slice(0,160),...(l.efeito!=null&&Math.abs(l.efeito)<=EFEITO_MAXIMO?{valor:l.efeito,unidade:"pp" as const}:{}),comparacao:l.efeito==null?"Ainda sem comparação":Math.abs(l.efeito)>EFEITO_MAXIMO?"Vendia pouco antes: não dá para concluir":"Quanto cresceu a mais que o resto do canal",evidencia:(l.efeito!=null&&Math.abs(l.efeito)>EFEITO_MAXIMO?"Sem conclusão":l.veredito)+" · "+(l.parcial?"Medição parcial. ":"")+l.leitura.slice(0,350),fonte:"Planejamento da Gerizo e pedidos",nota:"A comparação não comprova causalidade."});
  }
 }
 if(acompanhamento){
  if(acompanhamento.aviso)lacunas.push("Acompanhamento: "+acompanhamento.aviso.slice(0,450));
  for(const [i,p] of acompanhamento.precos.filter(p=>p.tabela!=null||p.vendidoAgora!=null).slice(0,5).entries()){
   add({id:"preco-"+i,capitulo:"Preço e tarifa",titulo:rotuloSku(p.sku,p.titulo,150),unidade:"BRL",visual:"barras",pontos:[...(p.tabela?[{rotulo:"Tabela",valor:p.tabela.preco}]:[]),...(p.vitrineAgora!=null?[{rotulo:"Vitrine período",valor:p.vitrineAgora}]:[]),...(p.vendidoAgora!=null?[{rotulo:"Preço vendido",valor:p.vendidoAgora}]:[])],evidencia:"Comissão de referência: "+(p.tabela?pct(p.tabela.comissao*100)+" ("+p.tabela.pela+")":"sem tabela")+" · praticada: "+(p.comissaoPraticada!=null?pct(p.comissaoPraticada*100):"sem dado"),fonte:"Tabela de preço e pedidos",nota:"Tabela vigente consultada; validar vigência histórica antes de atribuir diferença à campanha."});
  }
 }
 if(plano){
  if(plano.noCanalFalhou)lacunas.push("Agenda de promoções do canal indisponível.");
  for(const aviso of plano.avisos.slice(0,5))lacunas.push("Planejamento: "+aviso.slice(0,450));
  const proximas=plano.itens.filter(l=>["Planejada","Aprovada","Em andamento"].includes(l.status)&&l.fim>=hoje&&l.inicio<=somarDias(hoje,30)).sort((x,y)=>x.inicio.localeCompare(y.inicio));
  if(proximas.length)add({id:"programa",capitulo:"Criadas na Gerizo",titulo:"Ações já planejadas para os próximos 30 dias",valor:proximas.length,unidade:"numero",evidencia:proximas.slice(0,3).map(l=>fmt(l.inicio)+" · "+l.titulo.slice(0,90)).join(" | "),fonte:"Planejamento da Gerizo"});
  for(const [i,l] of proximas.slice(0,7).entries())add({id:"proximo-"+i,capitulo:"Criadas na Gerizo",titulo:l.titulo.slice(0,160),comparacao:fmt(l.inicio)+"–"+fmt(l.fim)+" · "+l.status,evidencia:(l.detalhes?.objetivo||"Objetivo ainda não registrado").slice(0,300),acao:l.detalhes?.responsavel?("Responsável: "+l.detalhes.responsavel).slice(0,300):undefined,fonte:"Planejamento da Gerizo"});
  const agenda=plano.noCanal.filter(p=>p.situacao!=="encerrada"&&p.dia<=somarDias(hoje,30)).sort((x,y)=>x.inicio.localeCompare(y.inicio));
  if(agenda.length)add({id:"agenda",capitulo:"Agenda do Mercado Livre (API)",titulo:"Campanhas em curso ou agendadas",valor:agenda.length,unidade:"numero",evidencia:"Leitura do canal: "+new Date(Math.max(...agenda.map(p=>Date.parse(p.lidoEm)))).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})+". Convites pendentes não entram.",fonte:"API do Mercado Livre: ativas e agendadas"});
  for(const [i,p] of agenda.slice(0,9).entries()){
   const sem=p.skus.filter(s=>plano.produtos.some(x=>x.sku.toUpperCase()===s.toUpperCase()&&x.estoque===0&&!x.semControle));
   add({id:"agenda-"+i,capitulo:"Agenda do Mercado Livre (API)",titulo:p.nome.slice(0,160),...(p.anuncios!=null?{valor:p.anuncios,unidade:"numero" as const}:{}),comparacao:(fmt(p.dia)+"–"+fmt(p.diaFim)+" · "+p.situacao+" · "+plano.contas.filter(c=>p.contas.includes(c.id)).map(c=>c.nome).join(" e ")).slice(0,300),evidencia:sem.length?sem.length+" produtos com estoque zero: "+sem.slice(0,3).map(x=>rotuloSku(x,plano.produtos.find(y=>y.sku.toUpperCase()===x.toUpperCase())?.titulo,110)).join("; "):"Conferir disponibilidade e preço antes do início.",acao:"Validar estoque, tabela de preço e tarifa no cadastro da campanha.",fonte:"API do Mercado Livre · "+p.codigo});
  }
  if(agendaItens?.length) {
   // A fonte sincronizada não registra todos os rebates por item; não inferir desconto de tarifa a partir do desconto do produto.
   const curtas=plano.noCanal.filter(p=>p.grupo==="relampago"&&p.dia<=ate&&p.diaFim>=de);
   if(curtas.length)add({id:"relampagos",capitulo:"Relâmpagos do Mercado Livre (API)",titulo:"Janelas relâmpago registradas",valor:curtas.length,unidade:"numero",evidencia:"Há janelas identificadas no calendário. Pedidos diários não permitem afirmar resultado nas horas exatas.",fonte:"API do Mercado Livre",nota:"Não classificar como sucesso ou fracasso sem vendas com horário e janela efetiva."});
  }
 }
 add({id:"fechamento",capitulo:"Próximos passos",titulo:"Prioridades para o próximo ciclo",evidencia:"Conferir estoque dos SKUs prioritários, validar preços das próximas promoções e acompanhar evolução das vendas.",acao:"Revisar o programa comercial com responsáveis, datas e indicadores.",fonte:"Recomendações, não compromissos"});
 return {schemaVersion:1,operationId:op.id,empresa:op.empresa||op.nome,titulo:de==="2026-11-01"&&ate==="2026-11-30"?"Black Friday · Novembro 2026":"Resultados comerciais",de,ate,asOf:new Date().toISOString(),tipo:"automatica",pricingMode:"tabela",cenas,lacunas:lacunas.slice(0,60)};
}

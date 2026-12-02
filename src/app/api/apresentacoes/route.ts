import { NextRequest, NextResponse } from "next/server";
import { clienteServidor } from "@/lib/supabase/servidor";
import { operacaoPadrao } from "@/lib/dados/operacao";
import { gerarApresentacao } from "@/lib/dados/apresentacoes-executivas";
import { clarearApresentacao } from "@/lib/dados/clarear-apresentacao";
import { dataValida, validarManifesto } from "@/lib/apresentacoes/contrato";
export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";
const resposta = (v:unknown,status=200)=>NextResponse.json(v,{status,headers:{"Cache-Control":"private, no-store"}});
async function contexto(){
 const sb=await clienteServidor();
 const user=(await sb.auth.getUser()).data.user;
 if(!user)return null;
 const op=await operacaoPadrao();
 if(!op)return null;
 return {sb,user,op};
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function GET(req:NextRequest){
 const c=await contexto(); if(!c)return resposta({erro:"Sessão ou operação indisponível."},401);
 const q=req.nextUrl.searchParams;
 if(q.get("modo")==="automatico"){
  const de=q.get("de"),ate=q.get("ate");
  const hoje=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo"}).format(new Date());
  if(!dataValida(de)||!dataValida(ate)||de>ate||ate>=hoje||Date.parse(ate)-Date.parse(de)>366*86400000)return resposta({erro:"Selecione até 367 dias completos."},400);
  try {return resposta(await gerarApresentacao(de,ate));}catch(e){console.error("[apresentacoes]",e);return resposta({erro:"Não foi possível montar o roteiro. Confira a operação e tente um período menor."},500);}
 }
 const id=q.get("id");
 if(id){
  if(!uuid.test(id))return resposta({erro:"Edição inválida."},400);
  const r=await c.sb.from("apresentacoes_executivas").select("id,manifesto,publicado_em").eq("operacao_id",c.op.id).eq("id",id).maybeSingle();
  if(r.error||!r.data||!validarManifesto(r.data.manifesto,c.op.id))return resposta({erro:"Edição indisponível."},404);
  return resposta({...r.data,manifesto:await clarearApresentacao(c.sb,r.data.manifesto)});
 }
 const r=await c.sb.from("apresentacoes_executivas").select("id,titulo,periodo_inicio,periodo_fim,criado_em,publicado_em").eq("operacao_id",c.op.id).order("criado_em",{ascending:false}).limit(100);
 if(r.error)return resposta({erro:"Catálogo indisponível. Verifique a migração 53 e as permissões."},503);
 return resposta({edicoes:r.data??[],operacao:c.op.id});
}
export async function POST(req:NextRequest){
 const c=await contexto();if(!c)return resposta({erro:"Sessão ou operação indisponível."},401);
 if(req.headers.get("origin")!==req.nextUrl.origin)return resposta({erro:"Origem inválida."},403);
 const tamanho=Number(req.headers.get("content-length")??0);
 if(tamanho>1500000)return resposta({erro:"Manifesto grande demais."},413);
 let v:unknown;try{const raw=await req.text();if(raw.length>1500000)return resposta({erro:"Manifesto grande demais."},413);v=JSON.parse(raw);}catch{return resposta({erro:"JSON inválido."},400);}
 if(!validarManifesto(v,c.op.id)||v.tipo!=="executiva")return resposta({erro:"Manifesto executivo inválido ou de outra operação."},400);
 const r=await c.sb.from("apresentacoes_executivas").insert({operacao_id:c.op.id,titulo:v.titulo,periodo_inicio:v.de,periodo_fim:v.ate,manifesto:v,criado_por:c.user.id}).select("id").single();
 if(r.error)return resposta({erro:"Não foi possível guardar o rascunho. Verifique migração e permissão de edição."},403);
 return resposta(r.data,201);
}
export async function PATCH(req:NextRequest){
 const c=await contexto();if(!c)return resposta({erro:"Sessão ou operação indisponível."},401);
 if(req.headers.get("origin")!==req.nextUrl.origin)return resposta({erro:"Origem inválida."},403);
 const id=req.nextUrl.searchParams.get("id")??"";
 if(!uuid.test(id))return resposta({erro:"Edição inválida."},400);
 const r=await c.sb.from("apresentacoes_executivas").update({publicado_em:new Date().toISOString()}).eq("operacao_id",c.op.id).eq("id",id).is("publicado_em",null).select("id").maybeSingle();
 if(r.error||!r.data)return resposta({erro:"Não foi possível publicar. Verifique a permissão de edição e o estado do rascunho."},403);
 return resposta(r.data);
}

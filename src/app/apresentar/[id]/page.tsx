import { notFound, redirect } from "next/navigation";
import { clienteServidor } from "@/lib/supabase/servidor";
import { validarManifesto } from "@/lib/apresentacoes/contrato";
import { clarearApresentacao } from "@/lib/dados/clarear-apresentacao";
import PalcoIndependente from "./palco";
export const dynamic = "force-dynamic";
export const metadata = { title: "Apresentação executiva", robots: { index: false, follow: false } };
export default async function Pagina({params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))notFound();
 // A sessão e o RLS determinam o acesso; o UUID não é uma chave pública.
 const sb=await clienteServidor({todasOperacoes:true});
 const {data:{user}}=await sb.auth.getUser();
 if(!user)redirect("/entrar?destino="+encodeURIComponent("/apresentar/"+id));
 const r=await sb.from("apresentacoes_executivas").select("operacao_id,manifesto").eq("id",id).maybeSingle();
 if(r.error||!r.data||!validarManifesto(r.data.manifesto,r.data.operacao_id)||r.data.manifesto.tipo!=="executiva")notFound();
 return <PalcoIndependente manifesto={await clarearApresentacao(sb,r.data.manifesto)}/>;
}

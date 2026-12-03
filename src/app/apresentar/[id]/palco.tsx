"use client";
import {useRouter} from "next/navigation";
import MotionExecutivo from "@/app/relatorios/apresentacao/motion-executivo";
import type {Manifesto} from "@/lib/apresentacoes/contrato";
export default function PalcoIndependente({manifesto}:{manifesto:Manifesto}){
 const router=useRouter();
 return <MotionExecutivo m={manifesto} standalone sair={()=>router.push("/relatorios/apresentacao?roteiro=executivo")}/>;
}

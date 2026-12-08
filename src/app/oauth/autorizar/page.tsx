import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Brand } from "@/components/ui/brand";
import { Button } from "@/components/ui/primitives";
import { listarOperacoes } from "@/lib/dados/operacao";
import { assinar, lerPedido, origemDe, resumo } from "@/lib/mcp/oauth";
import { clienteServidor, usuarioAtual } from "@/lib/supabase/servidor";
import { contasDeAceite, LIBERAR } from "@/lib/mcp/ferramentas";

export const dynamic = "force-dynamic";

const CAMPOS = ["response_type", "client_id", "redirect_uri", "state", "code_challenge", "code_challenge_method", "resource", "scope"];

/* Os campos voltam do navegador: tudo é conferido de novo antes de emitir o código. */
async function decidir(form: FormData) {
  "use server";
  const origem = origemDe(await headers());
  const campos = Object.fromEntries(CAMPOS.map((k) => [k, form.get(k)?.toString() || undefined]));
  const pedido = lerPedido(campos, origem);
  if ("invalido" in pedido) redirect("/");
  if ("devolver" in pedido) redirect(pedido.devolver);

  const volta = new URL(campos.redirect_uri!);
  if (form.get("decisao") === "autorizar") {
    const usuario = await usuarioAtual();
    if (!usuario) redirect("/entrar");
    volta.searchParams.set(
      "code",
      assinar("codigo", { u: usuario.id, r: campos.redirect_uri, ch: campos.code_challenge, ci: resumo(campos.client_id!) }, 300)
    );
  } else {
    volta.searchParams.set("error", "access_denied");
  }
  if (campos.state) volta.searchParams.set("state", campos.state);
  volta.searchParams.set("iss", origem);
  redirect(volta.toString());
}

export default async function Autorizar({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const campos = Object.fromEntries(CAMPOS.map((k) => [k, typeof sp[k] === "string" ? (sp[k] as string) : undefined]));
  const pedido = lerPedido(campos, origemDe(await headers()));
  if ("devolver" in pedido) redirect(pedido.devolver);

  const [usuario, empresas, sessao] = await Promise.all([
    usuarioAtual(),
    listarOperacoes().catch(() => []),
    clienteServidor().then((sb) => sb.auth.getSession()),
  ]);
  /* As contas travadas aparecem aqui, antes de conectar, e não no meio de um aceite. */
  const token = sessao.data.session?.access_token;
  const bloqueadas = token
    ? (await contasDeAceite(token, empresas).catch(() => [])).flatMap((e) =>
        e.contasMercadoLivre.filter((c) => c.aceitePelaGerizo !== "liberado").map((c) => `${c.conta} (${e.empresa})`)
      )
    : [];
  const nome = ("cliente" in pedido && pedido.cliente?.n) || "ChatGPT";

  return (
    <main className="gerizo-entry gerizo-entry--renewed">
      <section className="gerizo-entry-access">
        <div className="w-full max-w-[380px]">
          <div className="mb-12">
            <Brand descriptor />
          </div>
          {"invalido" in pedido ? (
            <p role="alert" className="text-[13px] text-down">{pedido.invalido}</p>
          ) : (
            <>
              <h1 className="text-[32px] font-semibold text-ink tracking-tight">Conectar {nome}</h1>
              <p className="text-[13px] text-ink-2 mt-1 mb-6">{usuario?.email}</p>
              <ul className="text-[13.5px] text-ink flex flex-col gap-2 mb-8 list-disc pl-5">
                <li>Ler os dados de {[...new Set(empresas.map((e) => e.empresa || e.nome))].join(", ") || "suas empresas"}</li>
                <li>Consultar o Mercado Livre ao vivo</li>
                <li>Aceitar promoções, com sua confirmação a cada vez</li>
              </ul>
              {bloqueadas.length > 0 && (
                <p role="note" className="-mt-4 mb-8 rounded-r1 bg-warn-wash px-3 py-2 text-[13px] text-ink">
                  <b>Aceite bloqueado:</b> {bloqueadas.join(", ")}. Para liberar: {LIBERAR}.
                </p>
              )}
              <form action={decidir} className="flex gap-2">
                {CAMPOS.map((k) => campos[k] && <input key={k} type="hidden" name={k} value={campos[k]} />)}
                <Button type="submit" name="decisao" value="autorizar" variant="primary" className="h-10 flex-1 justify-center">
                  Autorizar
                </Button>
                <Button type="submit" name="decisao" value="cancelar" className="h-10 justify-center">
                  Cancelar
                </Button>
              </form>
            </>
          )}
        </div>
      </section>
    </main>
  );
}

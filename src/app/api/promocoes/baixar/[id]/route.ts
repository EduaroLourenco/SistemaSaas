import { NextRequest, NextResponse } from "next/server";
import JSZip from "jszip";
import { pegarPacote } from "@/lib/planilhas/pacotes";

export const runtime = "nodejs";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Nome com acento no cabeçalho: a versão ASCII para quem não lê `filename*`. */
const anexo = (nome: string) =>
  `attachment; filename="${nome.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(nome)}`;

/**
 * Entrega o .zip gerado pelo processamento.
 *
 * `?so=planilhas` deixa o relatório de fora: com uma planilha só, ela vem
 * solta, em .xlsx, pronta para subir no Meli.
 *
 * Não apaga o pacote ao entregar: com dois botões, o segundo clique achava
 * 404. Quem limpa é `guardarPacote`, que tira os de mais de 15 minutos a
 * cada processamento.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const buffer = await pegarPacote(id);

  if (!buffer) {
    return NextResponse.json(
      { erro: "Pacote expirado ou inexistente. Processe as planilhas de novo." },
      { status: 404 }
    );
  }

  let corpo: Uint8Array = new Uint8Array(buffer);
  let tipo = "application/zip";
  let nome = "promocoes-processadas.zip";

  if (req.nextUrl.searchParams.get("so") === "planilhas") {
    const zip = await JSZip.loadAsync(buffer);
    const planilhas = Object.keys(zip.files).filter((n) => !zip.files[n].dir && n.startsWith("processado_"));
    if (planilhas.length === 1) {
      corpo = await zip.files[planilhas[0]].async("uint8array");
      tipo = XLSX;
      nome = planilhas[0];
    } else if (planilhas.length > 1) {
      const so = new JSZip();
      for (const n of planilhas) so.file(n, await zip.files[n].async("uint8array"));
      corpo = await so.generateAsync({ type: "uint8array" });
      nome = "planilhas-processadas.zip";
    }
  }

  return new NextResponse(corpo as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": tipo,
      "Content-Disposition": anexo(nome),
      "Content-Length": String(corpo.length),
    },
  });
}

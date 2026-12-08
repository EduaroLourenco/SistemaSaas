import { NextResponse, type NextRequest } from "next/server";
import { origemDe, recursoDe } from "@/lib/mcp/oauth";

/* RFC 9728: o endereço MCP diz quem autoriza. Com e sem o caminho no fim (/api/mcp). */
export function GET(req: NextRequest) {
  const o = origemDe(req.headers);
  return NextResponse.json({
    resource: recursoDe(o),
    authorization_servers: [o],
    scopes_supported: ["gerizo"],
    bearer_methods_supported: ["header"],
    resource_name: "Gerizo",
  });
}

import { NextResponse, type NextRequest } from "next/server";
import { origemDe } from "@/lib/mcp/oauth";

/* RFC 8414. `iss` volta no retorno: o ChatGPT exige para o redirecionamento novo dele. */
export function GET(req: NextRequest) {
  const o = origemDe(req.headers);
  return NextResponse.json({
    issuer: o,
    authorization_endpoint: `${o}/oauth/autorizar`,
    token_endpoint: `${o}/api/oauth/token`,
    registration_endpoint: `${o}/api/oauth/registrar`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["gerizo"],
    authorization_response_iss_parameter_supported: true,
  });
}

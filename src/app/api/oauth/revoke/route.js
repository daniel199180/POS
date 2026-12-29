import { revoke, oauthPost } from "@/lib/pos/mcp-oauth";
import { oauthStore } from "@/lib/pos/mcp-oauth-store";

export function POST(request) {
  return oauthPost(request, (params) => revoke(params, oauthStore));
}

import { serverMetadata } from "@/lib/pos/mcp-oauth";

export function GET() {
  return Response.json(serverMetadata);
}

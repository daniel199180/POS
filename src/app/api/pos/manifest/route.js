import {
  getApiErrorResponse,
  getCurrentUserContext,
  ForbiddenError,
} from "@/lib/pos/auth";

export async function GET() {
  try {
    const context = await getCurrentUserContext({ redirectToLogin: false });
    if (!context.isSuperAdmin) throw new ForbiddenError();
    // Keep the previous authenticated URL working for existing installations.
    return new Response(null, {
      status: 307,
      headers: {
        Location: "/pos.webmanifest",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return getApiErrorResponse(error);
  }
}

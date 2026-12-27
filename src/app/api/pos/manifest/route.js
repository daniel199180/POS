import {
  getApiErrorResponse,
  getCurrentUserContext,
  ForbiddenError,
} from "@/lib/pos/auth";

export async function GET() {
  try {
    const context = await getCurrentUserContext({ redirectToLogin: false });
    if (!context.isSuperAdmin) throw new ForbiddenError();
    return Response.json(
      {
        id: "/",
        name: "POS V1",
        short_name: "POS",
        lang: "es",
        start_url: "/",
        scope: "/",
        display: "standalone",
        theme_color: "#0a0a0a",
        background_color: "#ffffff",
        icons: [192, 512].map((size) => ({
          src: `/api/public/app-icon/${size}.png`,
          sizes: `${size}x${size}`,
          type: "image/png",
        })),
      },
      {
        headers: {
          "Content-Type": "application/manifest+json",
          "Cache-Control": "private, no-store",
          Vary: "Cookie",
        },
      },
    );
  } catch (error) {
    return getApiErrorResponse(error);
  }
}

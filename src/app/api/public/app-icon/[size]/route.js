import sharp from "sharp";
import { getLogoImage } from "@/lib/pos/settings";
import { getApiErrorResponse } from "@/lib/pos/auth";

export const runtime = "nodejs";

// Home-screen installers request icons independently of the logged-in tab.
export async function GET(request, { params }) {
  const { size } = await params;
  if (!["180.png", "192.png", "512.png"].includes(size))
    return new Response(null, { status: 404 });
  const pixels = parseInt(size, 10);
  try {
    const logo = await getLogoImage({});
    const background = "#ffffff";
    const pad = Math.round(pixels * 0.1);
    const side = pixels - 2 * pad;
    const data = await sharp(Buffer.from(logo.data))
      .rotate()
      .resize(side, side, { fit: "contain", background })
      .flatten({ background })
      .extend({ top: pad, bottom: pad, left: pad, right: pad, background })
      .png()
      .toBuffer();
    return new Response(data, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=300",
      },
    });
  } catch (error) {
    if (error.status === 404)
      return new Response(null, {
        status: 307,
        headers: { Location: "/pos-" + size },
      });
    return getApiErrorResponse(error);
  }
}

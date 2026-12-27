import { cookies } from "next/headers";
import {
  getCurrentUserContext,
  getApiErrorResponse,
  ForbiddenError,
} from "@/lib/pos/auth";
import {
  createAdminClient,
  createSessionAccount,
  SESSION_COOKIE,
} from "@/lib/appwrite/admin";
import { recentEvents, visibleTo, publicNotice } from "@/lib/pos/notifications";
import { devices, deviceId, validSubscription, pushKey } from "@/lib/pos/push";
import { assertRateLimit } from "@/lib/security/rate-limit";

export async function GET() {
  try {
    const { profile } = await getCurrentUserContext({ redirectToLogin: false });
    const events = await recentEvents(createAdminClient().databases);
    return Response.json({
      events: events
        .filter((event) => visibleTo(profile, event))
        .map(publicNotice),
      now: Date.now(),
      key: pushKey(),
    });
  } catch (error) {
    return getApiErrorResponse(error);
  }
}

export async function POST(request) {
  try {
    const { user, profile, userAgent } = await getCurrentUserContext({
      redirectToLogin: false,
    });
    if (!request.headers.get("content-type")?.startsWith("application/json"))
      throw new ForbiddenError();
    assertRateLimit({
      namespace: "notifications",
      key: user.id,
      limit: 30,
      windowMs: 60000,
    });
    const { subscription, disable } = await request.json();
    if (!validSubscription(subscription))
      return Response.json(
        { message: "Suscripción inválida." },
        { status: 400 },
      );
    const { databases } = createAdminClient();
    const target = { ...devices, documentId: deviceId(subscription.endpoint) };
    const current = await databases.getDocument(target).catch((error) => {
      if (error.code !== 404) throw error;
    });
    if (disable) {
      if (current?.userId === user.id) await databases.deleteDocument(target);
    } else {
      if (!pushKey())
        return Response.json(
          { message: "Push no configurado." },
          { status: 503 },
        );
      const secret = (await cookies()).get(SESSION_COOKIE).value;
      const session = await createSessionAccount(secret, userAgent).getSession({
        sessionId: "current",
      });
      if (
        current?.sessionId === session.$id &&
        current.userId === user.id &&
        JSON.parse(current.subscription).keys.auth === subscription.keys.auth
      )
        return Response.json({ ok: true });
      await databases.upsertDocument({
        ...target,
        permissions: [],
        data: {
          profileId: profile.id,
          userId: user.id,
          sessionId: session.$id,
          subscription: JSON.stringify({
            endpoint: subscription.endpoint,
            keys: {
              auth: subscription.keys.auth,
              p256dh: subscription.keys.p256dh,
            },
          }),
        },
      });
    }
    return Response.json({ ok: true });
  } catch (error) {
    return getApiErrorResponse(error);
  }
}

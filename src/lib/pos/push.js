import { createHash } from "node:crypto";
import { sendNotification } from "web-push";
import { createAdminClient } from "../appwrite/admin.js";
import { appwriteConfig } from "../appwrite/config.js";
import {
  listAll,
  recentEvents,
  visibleTo,
  publicNotice,
} from "./notifications.js";

export const devices = {
  databaseId: appwriteConfig.databaseId,
  collectionId: "push_subscriptions",
};

export function pushKey() {
  return (
    (process.env.VAPID_PRIVATE_KEY &&
      process.env.VAPID_SUBJECT &&
      process.env.VAPID_PUBLIC_KEY) ||
    ""
  );
}

export function deviceId(endpoint) {
  return createHash("sha256").update(endpoint).digest("hex").slice(0, 36);
}

export function validSubscription(value) {
  try {
    if (typeof value.endpoint !== "string" || value.endpoint.length > 2048)
      return false;
    const url = new URL(value.endpoint);
    // Never let clients direct the push server to arbitrary hosts.
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      url.hash ||
      !/^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(
        url.hostname,
      )
    )
      return false;
    return (
      /^[\w-]{87}$/.test(value.keys.p256dh) &&
      /^[\w-]{22}$/.test(value.keys.auth)
    );
  } catch {
    return false;
  }
}

export async function deliver(
  client,
  device,
  events,
  delivered,
  send = sendNotification,
) {
  const { databases, users } = client;
  const remove = () =>
    databases.deleteDocument({ ...devices, documentId: device.$id });
  const profile = await databases.getDocument({
    databaseId: devices.databaseId,
    collectionId: appwriteConfig.collections.userProfiles,
    documentId: device.profileId,
  });
  if (profile.userId !== device.userId || profile.isActive === false)
    return remove();
  const applicable = events.filter(
    (event) =>
      event.at >= Date.parse(device.$updatedAt) && visibleTo(profile, event),
  );
  if (!applicable.length) return;
  const { sessions } = await users.listSessions({ userId: device.userId });
  if (
    !sessions.some(
      (session) =>
        session.$id === device.sessionId &&
        Date.parse(session.expire) > Date.now(),
    )
  )
    return remove();
  const subscription = JSON.parse(device.subscription);
  if (!validSubscription(subscription)) return remove();
  let failed = false;
  for (const event of applicable) {
    const key = device.$id + ":" + event.id;
    if (delivered.has(key)) continue;
    try {
      await send(subscription, JSON.stringify(publicNotice(event)), {
        TTL: 120,
        timeout: 8000,
        vapidDetails: {
          subject: process.env.VAPID_SUBJECT,
          publicKey: pushKey(),
          privateKey: process.env.VAPID_PRIVATE_KEY,
        },
      });
      delivered.set(key, event.at);
    } catch (error) {
      if ([404, 410].includes(error.statusCode)) return remove();
      failed = true;
    }
  }
  if (failed) throw new Error("Push delivery failed");
}

export function startDelivery() {
  const started = Date.now();
  const seen = new Map();
  const delivered = new Map();
  async function tick() {
    try {
      const client = createAdminClient();
      const events = (await recentEvents(client.databases)).filter(
        (event) => event.at >= started && !seen.has(event.id),
      );
      if (!events.length) return;
      const targets = await listAll(client.databases, devices.collectionId);
      let failed = false;
      for (let i = 0; i < targets.length; i += 10) {
        const results = await Promise.allSettled(
          targets
            .slice(i, i + 10)
            .map((device) => deliver(client, device, events, delivered)),
        );
        if (results.some((result) => result.status === "rejected")) {
          failed = true;
          console.warn("POS: no se pudo entregar un aviso push.");
        }
      }
      if (!failed) for (const event of events) seen.set(event.id, event.at);
    } catch {
      console.warn("POS: error al consultar notificaciones.");
    } finally {
      for (const [id, at] of seen)
        if (at < Date.now() - 150000) seen.delete(id);
      for (const [id, at] of delivered)
        if (at < Date.now() - 150000) delivered.delete(id);
      setTimeout(tick, 10000).unref();
    }
  }
  void tick();
}

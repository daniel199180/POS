export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.APPWRITE_API_KEY &&
    process.env.POS_PUSH_WORKER === "true" &&
    !globalThis.posPushStarted
  ) {
    const { pushKey, startDelivery } = await import("./lib/pos/push.js");
    if (pushKey()) {
      globalThis.posPushStarted = true;
      startDelivery();
    }
  }
}

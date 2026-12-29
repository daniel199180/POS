import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import {
  callback,
  challenge,
  clientId,
  consentRedirect,
  consentTicket,
  exchange,
  issuer,
  oauthPost,
  parseAuthorization,
  resource,
  resourceMetadata,
  revoke,
  serverMetadata,
  validAccess,
} from "../src/lib/pos/mcp-oauth.js";

process.env.PAYMENT_CREDENTIALS_SECRET = randomBytes(32).toString("hex");
const verifier = randomBytes(48).toString("base64url");
const params = {
  client_id: clientId,
  redirect_uri: callback,
  response_type: "code",
  scope: "pos.read offline_access",
  resource,
  state: "a+b &c",
  code_challenge_method: "S256",
  code_challenge: createHash("sha256").update(verifier).digest("base64url"),
};
const admin = { isSuperAdmin: true, user: { id: "u" }, profile: { id: "p" } };
function fixture(scope = params.scope) {
  const rows = new Map();
  const store = {
    active: async (grant) =>
      grant.version === "active" &&
      grant.userId === "u" &&
      grant.profileId === "p",
    read: async (id) => (rows.get(id)?.revoked ? null : rows.get(id)),
    create: async (grant) => {
      if (rows.has(grant.id)) return false;
      rows.set(grant.id, grant);
      return true;
    },
    change: async (id, update) => update(await store.read(id)),
  };
  const ticket = consentTicket(
    { ...params, scope },
    "session",
    admin,
    "active",
  );
  const url = consentRedirect(ticket, "allow", "session", admin, "active");
  const request = {
    grant_type: "authorization_code",
    client_id: clientId,
    redirect_uri: callback,
    resource,
    code: url.searchParams.get("code"),
    code_verifier: verifier,
  };
  return { store, ticket, url, request };
}
const refresh = (token) => ({
  grant_type: "refresh_token",
  client_id: clientId,
  resource,
  refresh_token: token,
});

test("discovery advertises one resource, PKCE, issuer identification and CIMD", () => {
  assert.equal(challenge().status, 401);
  assert.ok(
    challenge()
      .headers.get("www-authenticate")
      .includes(issuer + "/.well-known/oauth-protected-resource/api/mcp"),
  );
  assert.deepEqual(resourceMetadata.authorization_servers, [
    serverMetadata.issuer,
  ]);
  assert.deepEqual(resourceMetadata.scopes_supported, ["pos.read"]);
  assert.equal(serverMetadata.client_id_metadata_document_supported, true);
  assert.equal(
    serverMetadata.authorization_response_iss_parameter_supported,
    true,
  );
  assert.deepEqual(serverMetadata.code_challenge_methods_supported, ["S256"]);
});
test("reject untrusted clients, callbacks, scopes, duplicate resources and PKCE downgrade", () => {
  assert.deepEqual(parseAuthorization(params), params);
  for (const patch of [
    { client_id: "https://example.org/client.json" },
    { redirect_uri: callback + "?next=evil" },
    { scope: "pos.write" },
    { resource: issuer },
    { resource: [resource, resource] },
    { code_challenge_method: "plain" },
    { code_challenge: "" },
    { response_type: "token" },
  ])
    assert.equal(parseAuthorization({ ...params, ...patch }), null);
});
test("explicit authorization requires the same active superadmin session and settings", () => {
  const { ticket, url } = fixture();
  const cashier = { ...admin, isSuperAdmin: false };
  assert.equal(consentTicket(params, "session", cashier, "active"), null);
  assert.equal(consentTicket(params, "session", admin, ""), null);
  for (const [session, user, version] of [
    ["other", admin, "active"],
    ["session", cashier, "active"],
    ["session", admin, "changed"],
  ]) {
    assert.equal(
      consentRedirect(ticket, "allow", session, user, version),
      null,
    );
  }
  const denied = consentRedirect(ticket, "deny", "session", admin, "active");
  assert.equal(denied.searchParams.get("error"), "access_denied");
  assert.equal(denied.searchParams.has("code"), false);
  for (const response of [url, denied]) {
    assert.equal(response.origin + response.pathname, callback);
    assert.equal(response.searchParams.get("state"), params.state);
    assert.equal(response.searchParams.get("iss"), issuer);
  }
});
test("code is single-use and bound to PKCE, client, callback and audience", async () => {
  const { store, request } = fixture("pos.read");
  for (const patch of [
    { code_verifier: "a".repeat(64) },
    { redirect_uri: issuer },
    { client_id: "other" },
    { resource: issuer },
    { code: "invalid" },
  ]) {
    assert.ok((await exchange({ ...request, ...patch }, store)).error);
  }
  const tokens = await exchange(request, store);
  assert.equal(tokens.refresh_token, undefined);
  assert.equal(await validAccess(tokens.access_token, store), true);
  assert.equal((await exchange(request, store)).error, "invalid_grant");
  store.active = async () => false;
  assert.equal(await validAccess(tokens.access_token, store), false);
});
test("access expires and replaying a rotated refresh token revokes the family", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { store, request } = fixture();
  const first = await exchange(request, store);
  t.mock.timers.tick(901000);
  assert.equal(await validAccess(first.access_token, store), false);
  const next = await exchange(refresh(first.refresh_token), store);
  assert.equal(await validAccess(next.access_token, store), true);
  assert.equal(
    (await exchange(refresh(first.refresh_token), store)).error,
    "invalid_grant",
  );
  assert.equal(await validAccess(next.access_token, store), false);
  assert.equal(
    (await exchange(refresh(next.refresh_token), store)).error,
    "invalid_grant",
  );
});
test("revoking either token invalidates both and does not reopen redemption", async () => {
  for (const key of ["access_token", "refresh_token"]) {
    const { store, request } = fixture();
    const tokens = await exchange(request, store);
    await revoke({ client_id: clientId, token: tokens[key] }, store);
    assert.equal(await validAccess(tokens.access_token, store), false);
    assert.ok((await exchange(refresh(tokens.refresh_token), store)).error);
    assert.ok((await exchange(request, store)).error);
  }
});
test("expired tickets, codes and grants cannot be exchanged", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { store, request, ticket } = fixture();
  const other = fixture();
  const tokens = await exchange(other.request, other.store);
  t.mock.timers.tick(31 * 86400000);
  assert.equal(
    consentRedirect(ticket, "allow", "session", admin, "active"),
    null,
  );
  assert.ok((await exchange(request, store)).error);
  assert.ok((await exchange(refresh(tokens.refresh_token), other.store)).error);
});
test("reject duplicate form fields and oversized payloads", async () => {
  for (const body of [
    new URLSearchParams("code=x&code=y"),
    new URLSearchParams({ code: "x".repeat(17000) }),
  ]) {
    const response = await oauthPost(
      new Request(issuer, { method: "POST", body }),
      () => ({}),
    );
    assert.equal(response.status, 400);
  }
});

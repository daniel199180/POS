import { test } from "node:test";
import assert from "node:assert/strict";
import { mcpReportContext } from "../src/lib/pos/mcp-oauth-store.js";
import { reportBranchQueries } from "../src/lib/pos/report-data.js";
import { createHash, randomBytes } from "node:crypto";
import {
  oauthClientName,
  verifyClientMetadata,
  challenge,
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
  accessContext,
} from "../src/lib/pos/mcp-oauth.js";

process.env.PAYMENT_CREDENTIALS_SECRET = randomBytes(32).toString("hex");
const verifier = randomBytes(48).toString("base64url");
const clientId = "https://chatgpt.com/oauth/client.json";
const callback = "https://chatgpt.com/connector_platform_oauth_redirect";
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
const superAdmin = {
  isAdmin: true,
  isSuperAdmin: true,
  user: { id: "u" },
  profile: { id: "p", role: "super_admin" },
};
const admin = {
  ...superAdmin,
  isSuperAdmin: false,
  profile: { id: "p", role: "admin" },
  allowedBranchIds: ["A", "B"],
};
const cashier = {
  ...admin,
  isAdmin: false,
  profile: { id: "p", role: "cashier" },
};
const user = { $id: "u", status: true };
const profile = {
  $id: "p",
  userId: "u",
  role: "admin",
  isActive: true,
  allowedBranchIds: ["A", "B"],
};
function fixture(
  scope = params.scope,
  context = superAdmin,
  client = params,
  decision = "allow",
) {
  const rows = new Map();
  const store = {
    resolveContext: async (grant) =>
      grant.version === "active"
        ? mcpReportContext(grant, user, {
            ...profile,
            role: context.profile.role,
          })
        : null,
    read: async (id) => (rows.get(id)?.revoked ? null : rows.get(id)),
    create: async (grant) => {
      if (rows.has(grant.id)) return false;
      rows.set(grant.id, grant);
      return true;
    },
    change: async (id, update) => update(await store.read(id)),
  };
  const ticket = consentTicket(
    {
      ...params,
      scope,
      client_id: client.client_id,
      redirect_uri: client.redirect_uri,
    },
    "session",
    context,
    "active",
  );
  const url = consentRedirect(ticket, decision, "session", context, "active");
  const request = {
    grant_type: "authorization_code",
    client_id: client.client_id,
    redirect_uri: client.redirect_uri,
    resource,
    code: url.searchParams.get("code"),
    code_verifier: verifier,
  };
  return { store, ticket, url, request };
}
async function validAccess(token, store) {
  return Boolean(await accessContext(token, store));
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
  assert.deepEqual(resourceMetadata.scopes_supported, [
    "pos.read",
    "products.write",
  ]);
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

  assert.equal(consentTicket(params, "session", cashier, "active"), null);
  assert.equal(consentTicket(params, "session", admin, ""), null);
  for (const [session, user, version] of [
    ["other", superAdmin, "active"],
    ["session", admin, "active"],
    ["session", cashier, "active"],
    ["session", superAdmin, "changed"],
  ]) {
    assert.equal(
      consentRedirect(ticket, "allow", session, user, version),
      null,
    );
  }
  const denied = consentRedirect(
    ticket,
    "deny",
    "session",
    superAdmin,
    "active",
  );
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
  store.resolveContext = async () => null;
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
    consentRedirect(ticket, "allow", "session", superAdmin, "active"),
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

test("administrator OAuth scopes both initial and refreshed access to current branches", async () => {
  const { store, request } = fixture(params.scope, admin);
  const tokens = await exchange(request, store);
  const context = await accessContext(tokens.access_token, store);
  assert.equal(context.isSuperAdmin, false);
  assert.deepEqual(context.reportBranchIds, ["A", "B"]);
  assert.deepEqual(JSON.parse(reportBranchQueries(context)[0]).values, [
    "A",
    "B",
  ]);
  assert.deepEqual(JSON.parse(reportBranchQueries(context, "B")[0]).values, [
    "B",
  ]);
  assert.equal(
    JSON.parse(reportBranchQueries(context, null, "$id")[0]).attribute,
    "$id",
  );
  assert.throws(() => reportBranchQueries(context, "C"), { status: 403 });
  store.resolveContext = async (grant) =>
    mcpReportContext(grant, user, { ...profile, allowedBranchIds: ["A"] });
  assert.deepEqual(
    (await accessContext(tokens.access_token, store)).reportBranchIds,
    ["A"],
  );
  const next = await exchange(refresh(tokens.refresh_token), store);
  assert.deepEqual(
    (await accessContext(next.access_token, store)).reportBranchIds,
    ["A"],
  );
  store.resolveContext = async (grant) =>
    mcpReportContext(grant, user, { ...profile, role: "cashier" });
  assert.equal(await accessContext(next.access_token, store), null);
  assert.equal(
    (await exchange(refresh(next.refresh_token), store)).error,
    "invalid_grant",
  );
});

test("only active administrators with an assignment and active superadmins can connect", () => {
  const grant = { userId: "u", profileId: "p", role: "admin" };
  assert.equal(
    consentTicket(
      params,
      "session",
      { ...admin, allowedBranchIds: [] },
      "active",
    ),
    null,
  );
  for (const patch of [
    { role: "cashier" },
    { role: "super_admin" },
    { isActive: false },
    { allowedBranchIds: [] },
    { userId: "other" },
    { $id: "other" },
  ]) {
    assert.equal(mcpReportContext(grant, user, { ...profile, ...patch }), null);
  }
  assert.equal(
    mcpReportContext(grant, { ...user, status: false }, profile),
    null,
  );
  assert.deepEqual(
    mcpReportContext(grant, user, {
      ...profile,
      allowedBranchIds: [],
      branchId: "Z",
    }).reportBranchIds,
    ["Z"],
  );
  const oldGrant = { userId: "u", profileId: "p" };
  assert.equal(mcpReportContext(oldGrant, user, profile), null);
  const global = mcpReportContext(oldGrant, user, {
    ...profile,
    role: "super_admin",
  });
  assert.equal(global.isSuperAdmin, true);
  assert.deepEqual(reportBranchQueries(global), []);
});

const clients = [
  { name: "ChatGPT", client_id: clientId, redirect_uri: callback },
  {
    name: "Antigravity",
    client_id: "https://antigravity.google/oauth/client-metadata.json",
    redirect_uri: "https://antigravity.google/oauth-callback",
  },
  {
    name: "Claude",
    client_id: "https://claude.ai/oauth/mcp-oauth-client-metadata",
    redirect_uri: "https://claude.ai/api/mcp/auth_callback",
  },
];

for (const client of clients) {
  test(
    client.name +
      " uses its own callback and cannot exchange or revoke another client's grants",
    async () => {
      const { client_id, redirect_uri } = client;
      const input = { ...params, client_id, redirect_uri };
      assert.deepEqual(parseAuthorization(input), input);
      assert.equal(oauthClientName(client_id), client.name);
      assert.equal(
        parseAuthorization({
          ...input,
          redirect_uri: redirect_uri + "?next=evil",
        }),
        null,
      );
      const { store, request, ticket, url } = fixture(
        params.scope,
        admin,
        client,
      );
      const denied = consentRedirect(
        ticket,
        "deny",
        "session",
        admin,
        "active",
      );
      for (const response of [url, denied]) {
        assert.equal(response.origin + response.pathname, redirect_uri);
        assert.equal(response.searchParams.get("state"), params.state);
        assert.equal(response.searchParams.get("iss"), issuer);
      }
      const others = clients.filter((other) => other !== client);
      for (const other of others) {
        assert.equal(
          parseAuthorization({ ...input, redirect_uri: other.redirect_uri }),
          null,
        );
        assert.equal(
          (await exchange({ ...request, ...other }, store)).error,
          "invalid_grant",
        );
      }
      const first = await exchange(request, store);
      assert.deepEqual(
        (await accessContext(first.access_token, store)).reportBranchIds,
        ["A", "B"],
      );
      for (const other of others) {
        assert.equal(
          (
            await exchange(
              { ...refresh(first.refresh_token), client_id: other.client_id },
              store,
            )
          ).error,
          "invalid_grant",
        );
        for (const token of [first.refresh_token, first.access_token]) {
          await revoke({ client_id: other.client_id, token }, store);
          assert.ok(await validAccess(first.access_token, store));
        }
      }
      const next = await exchange(
        { ...refresh(first.refresh_token), client_id },
        store,
      );
      assert.ok(await validAccess(next.access_token, store));
      await revoke({ client_id, token: next.refresh_token }, store);
      assert.equal(await validAccess(next.access_token, store), false);
    },
  );
}

test("client metadata must match the pinned URL, callback and public auth method", async (t) => {
  let data;
  const fetchMock = t.mock.method(globalThis, "fetch", async () =>
    Response.json(data),
  );
  assert.equal(
    await verifyClientMetadata("https://example.org/client.json"),
    false,
  );
  assert.equal(fetchMock.mock.callCount(), 0);
  for (const client of clients) {
    data = {
      client_id: client.client_id,
      redirect_uris: [client.redirect_uri],
      token_endpoint_auth_method: "none",
    };
    assert.equal(await verifyClientMetadata(client.client_id), true);
    const call = fetchMock.mock.calls.at(-1);
    assert.equal(call.arguments[0], client.client_id);
    assert.equal(call.arguments[1].redirect, "error");
    for (const patch of [
      { client_id: "https://example.org" },
      { redirect_uris: ["https://example.org"] },
      { token_endpoint_auth_method: "client_secret_basic" },
    ]) {
      const valid = data;
      data = { ...valid, ...patch };
      assert.equal(await verifyClientMetadata(client.client_id), false);
      data = valid;
    }
  }
});

test("existing ChatGPT grants remain usable only by ChatGPT", async () => {
  const { store, request } = fixture();
  const first = await exchange(request, store);
  const grant = await store.read(first.access_token.split(".")[1]);
  delete grant.clientId;
  assert.equal(
    (
      await exchange(
        { ...refresh(first.refresh_token), client_id: clients[1].client_id },
        store,
      )
    ).error,
    "invalid_grant",
  );
  const next = await exchange(refresh(first.refresh_token), store);
  assert.ok(await validAccess(next.access_token, store));
});

test("product writes require a requested scope and a separate grant from the account owner", async () => {
  const read = fixture();
  assert.equal(
    consentRedirect(
      read.ticket,
      "allow-products",
      "session",
      superAdmin,
      "active",
    ),
    null,
  );
  assert.equal(
    parseAuthorization({
      ...params,
      scope: "pos.read products.write everything",
    }),
    null,
  );
  assert.equal(
    parseAuthorization({
      ...params,
      scope: "pos.read products.write products.write",
    }),
    null,
  );
  for (const client of clients) {
    for (const decision of ["allow", "allow-products"]) {
      const { request, store } = fixture(
        "pos.read products.write offline_access",
        admin,
        client,
        decision,
      );
      const tokens = await exchange(request, store);
      assert.equal(
        tokens.scope.includes("products.write"),
        decision === "allow-products",
      );
      const context = await accessContext(tokens.access_token, store);
      assert.equal(context.canWriteProducts, decision === "allow-products");
      assert.deepEqual(context.allowedBranchIds, admin.allowedBranchIds);
      const next = await exchange(
        { ...refresh(tokens.refresh_token), client_id: client.client_id },
        store,
      );
      assert.equal(
        (await accessContext(next.access_token, store)).canWriteProducts,
        decision === "allow-products",
      );
    }
  }
});

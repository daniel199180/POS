import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod/v4";
import { decryptCredentials, encryptCredentials } from "./payments.js";
import { assertRateLimit, requestFingerprint } from "../security/rate-limit.js";

// One resource. Fetch metadata only from pinned client IDs, never from arbitrary input.
export const issuer = "https://pos.vcfashionschool.edu.bo";
export const resource = issuer + "/api/mcp";
const chatgptId = "https://chatgpt.com/oauth/client.json";
const clients = new Map([
  [
    chatgptId,
    {
      name: "ChatGPT",
      callback: "https://chatgpt.com/connector_platform_oauth_redirect",
    },
  ],
  [
    "https://antigravity.google/oauth/client-metadata.json",
    {
      name: "Antigravity",
      callback: "https://antigravity.google/oauth-callback",
    },
  ],
  [
    "https://claude.ai/oauth/mcp-oauth-client-metadata",
    {
      name: "Claude",
      callback: "https://claude.ai/api/mcp/auth_callback",
    },
  ],
]);

// Before multi-client support, only ChatGPT could obtain a code or grant.
function belongsTo(record, clientId) {
  return (record.clientId ?? chatgptId) === clientId;
}

export function oauthClientName(clientId) {
  return clients.get(clientId)?.name;
}

const scope = "pos.read";
export const productWriteScope = "products.write";
const resourceScopes = [scope, productWriteScope];
const supportedScopes = [...resourceScopes, "offline_access"];
const accessLifetime = 900;
const metadataUrl = issuer + "/.well-known/oauth-protected-resource/api/mcp";
export const resourceMetadata = {
  resource,
  authorization_servers: [issuer],
  scopes_supported: resourceScopes,
  bearer_methods_supported: ["header"],
};
export const serverMetadata = {
  issuer,
  authorization_endpoint: issuer + "/oauth/authorize",
  token_endpoint: issuer + "/api/oauth/token",
  revocation_endpoint: issuer + "/api/oauth/revoke",
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"],
  scopes_supported: supportedScopes,
  token_endpoint_auth_methods_supported: ["none"],
  revocation_endpoint_auth_methods_supported: ["none"],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
};

export function challenge() {
  return Response.json(
    { message: "No autorizado." },
    {
      status: 401,
      headers: {
        "WWW-Authenticate":
          'Bearer resource_metadata="' +
          metadataUrl +
          '", scope="' +
          resourceScopes.join(" ") +
          '"',
        "Cache-Control": "no-store",
      },
    },
  );
}

export async function verifyClientMetadata(clientId) {
  const client = clients.get(clientId);
  if (!client) return false;
  const response = await fetch(clientId, {
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    next: { revalidate: 3600 },
  });
  if (!response.ok) return false;
  const data = await response.json();
  const methods = data.token_endpoint_auth_methods_supported ?? [
    data.token_endpoint_auth_method,
  ];
  return (
    data.client_id === clientId &&
    Array.isArray(data.redirect_uris) &&
    data.redirect_uris.includes(client.callback) &&
    Array.isArray(methods) &&
    methods.includes("none")
  );
}

const scopes = z
  .string()
  .max(100)
  .refine((value) => {
    const parts = value.split(" ");
    return (
      parts.includes(scope) &&
      new Set(parts).size === parts.length &&
      parts.every((part) => supportedScopes.includes(part))
    );
  });
const authorization = z.object({
  client_id: z.string(),
  redirect_uri: z.string(),
  response_type: z.literal("code"),
  code_challenge_method: z.literal("S256"),
  code_challenge: z.string().regex(/^[\w-]{43}$/),
  state: z.string().min(1).max(2048),
  resource: z.literal(resource),
  scope: scopes.default(scope),
});
export function parseAuthorization(params) {
  const parsed = authorization.safeParse(params);
  if (!parsed.success) return null;
  const { client_id, redirect_uri } = parsed.data;
  return clients.get(client_id)?.callback === redirect_uri ? parsed.data : null;
}

const digest = (value) =>
  createHash("sha256").update(value).digest("base64url");
export function equalSecret(a, b) {
  if (!a || !b) return false;
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function seal(kind, properties) {
  const value = encryptCredentials({ kind, aud: resource, ...properties });
  return Buffer.from(value).toString("base64url");
}
function open(kind, value) {
  try {
    if (!value || value.length > 8192 || !/^[\w-]+$/.test(value)) return null;
    const decoded = decryptCredentials(
      Buffer.from(value, "base64url").toString(),
    );
    if (
      decoded?.kind === kind &&
      decoded.aud === resource &&
      decoded.expires > Date.now()
    )
      return decoded;
  } catch {
    /* Malformed or unauthenticated ciphertext. */
  }
  return null;
}

export function canAuthorizeMcp(context) {
  return Boolean(
    context?.isAdmin &&
      (context.isSuperAdmin || context.allowedBranchIds?.length),
  );
}

export function consentTicket(params, session, context, version) {
  if (!session || !canAuthorizeMcp(context) || !version) return null;
  return seal("consent", {
    params,
    id: "oauth_" + randomBytes(15).toString("hex"),
    session: digest(session),
    userId: context.user.id,
    role: context.profile.role,
    version,
    expires: Date.now() + 600000,
  });
}

export function consentRedirect(ticket, decision, session, context, version) {
  const request = open("consent", ticket);
  if (
    !session ||
    !canAuthorizeMcp(context) ||
    !version ||
    !request ||
    request.session !== digest(session) ||
    request.userId !== context.user.id ||
    request.role !== context.profile.role ||
    request.version !== version
  )
    return null;
  const params = parseAuthorization(request.params);
  if (!params || !["allow", "allow-products", "deny"].includes(decision))
    return null;
  const requested = params.scope.split(" ");
  const write = decision === "allow-products";
  if (write && !requested.includes(productWriteScope)) return null;
  const approved = requested.filter(
    (item) => write || item !== productWriteScope,
  );
  const url = new URL(params.redirect_uri);
  url.searchParams.set("state", params.state);
  url.searchParams.set("iss", issuer);
  if (decision === "deny") url.searchParams.set("error", "access_denied");
  else
    url.searchParams.set(
      "code",
      seal("code", {
        id: request.id,
        clientId: params.client_id,
        redirectUri: params.redirect_uri,
        userId: context.user.id,
        profileId: context.profile.id,
        role: context.profile.role,
        challenge: params.code_challenge,
        scope: approved.join(" "),
        version,
        expires: Date.now() + 90000,
      }),
    );
  return url;
}

function issue(grant) {
  const secret = randomBytes(32).toString("base64url");
  grant.accessHash = digest(secret);
  grant.accessUntil = Math.min(
    grant.expires,
    Date.now() + accessLifetime * 1000,
  );
  const result = {
    access_token: "pos_at." + grant.id + "." + secret,
    token_type: "Bearer",
    expires_in: Math.floor((grant.accessUntil - Date.now()) / 1000),
    scope: grant.scope,
  };
  if (grant.scope.includes("offline_access")) {
    result.refresh_token = seal("refresh", {
      id: grant.id,
      sequence: grant.sequence,
      expires: grant.expires,
    });
  }
  return result;
}

function parseAccess(value) {
  const match = /^pos_at\.(oauth_[a-f0-9]{30})\.([\w-]{43})$/.exec(value);
  return match && { id: match[1], hash: digest(match[2]) };
}

export async function accessContext(value, store) {
  const token = parseAccess(value);
  if (!token) return null;
  const grant = await store.read(token.id);
  if (
    !grant ||
    grant.aud !== resource ||
    !(grant.accessUntil > Date.now()) ||
    !equalSecret(grant.accessHash, token.hash)
  )
    return null;
  return store.resolveContext(grant);
}

export async function exchange(params, store) {
  if (
    !clients.has(params.client_id) ||
    params.client_secret ||
    params.client_assertion
  )
    return { error: "invalid_client" };
  if (params.resource !== undefined && params.resource !== resource)
    return { error: "invalid_target" };
  if (params.grant_type === "authorization_code") {
    const code = open("code", params.code);
    if (
      !code ||
      !belongsTo(code, params.client_id) ||
      params.redirect_uri !== clients.get(params.client_id).callback ||
      (code.redirectUri !== undefined &&
        code.redirectUri !== params.redirect_uri) ||
      !/^[\w.~\-]{43,128}$/.test(params.code_verifier || "") ||
      !equalSecret(code.challenge, digest(params.code_verifier)) ||
      !(await store.resolveContext(code))
    )
      return { error: "invalid_grant" };
    const { id, userId, profileId, scope, version } = code;
    const grant = {
      id,
      userId,
      profileId,
      clientId: params.client_id,
      role: code.role,
      scope,
      version,
      aud: resource,
      sequence: 0,
      expires:
        Date.now() +
        (scope.includes("offline_access")
          ? 30 * 86400000
          : accessLifetime * 1000),
    };
    const tokens = issue(grant);
    // Atomic creation is the one-time redemption marker, retained even after revocation.
    return (await store.create(grant)) ? tokens : { error: "invalid_grant" };
  }
  if (params.grant_type !== "refresh_token")
    return { error: "unsupported_grant_type" };
  const refresh = open("refresh", params.refresh_token);
  if (!refresh) return { error: "invalid_grant" };
  return store.change(refresh.id, async (grant) => {
    if (
      !grant ||
      !belongsTo(grant, params.client_id) ||
      grant.aud !== resource ||
      grant.expires <= Date.now() ||
      !grant.scope.includes("offline_access")
    )
      return { error: "invalid_grant" };
    if (
      refresh.sequence !== grant.sequence ||
      !(await store.resolveContext(grant))
    ) {
      grant.revoked = true;
      return { error: "invalid_grant" };
    }
    if (
      params.scope !== undefined &&
      params.scope.split(" ").sort().join(" ") !==
        grant.scope.split(" ").sort().join(" ")
    )
      return { error: "invalid_scope" };
    grant.sequence++;
    return issue(grant);
  });
}

export async function revoke(params, store) {
  if (!clients.has(params.client_id)) return { error: "invalid_client" };
  if (!params.token) return { error: "invalid_request" };
  const access = parseAccess(params.token);
  const refresh = access ? null : open("refresh", params.token);
  if (access || refresh)
    await store.change((access || refresh).id, async (grant) => {
      if (
        grant &&
        belongsTo(grant, params.client_id) &&
        (refresh || equalSecret(access.hash, grant.accessHash))
      )
        grant.revoked = true;
    });
  return {};
}

export async function oauthPost(request, action) {
  try {
    assertRateLimit({
      namespace: "mcp-oauth",
      key: requestFingerprint(request),
      limit: 80,
      windowMs: 60000,
    });
    if (
      request.headers.has("authorization") ||
      request.headers.get("content-type")?.split(";")[0] !==
        "application/x-www-form-urlencoded" ||
      Number(request.headers.get("content-length")) > 16384
    )
      return Response.json({ error: "invalid_request" }, { status: 400 });
    let body = "";
    const decoder = new TextDecoder();
    for await (const chunk of request.body || []) {
      body += decoder.decode(chunk, { stream: true });
      if (body.length > 16384)
        return Response.json({ error: "invalid_request" }, { status: 400 });
    }
    const fields = new URLSearchParams(body + decoder.decode());
    const params = Object.fromEntries(fields);
    if (fields.size !== Object.keys(params).length)
      return Response.json({ error: "invalid_request" }, { status: 400 });
    const result = await action(params);
    if (result instanceof Response) return result;
    return Response.json(result, {
      status: result.error ? 400 : 200,
      headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
    });
  } catch (error) {
    if (error.status === 429)
      return Response.json(
        { error: "temporarily_unavailable" },
        { status: 429 },
      );
    return Response.json({ error: "server_error" }, { status: 500 });
  }
}

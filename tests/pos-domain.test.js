import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server.js";
import { unstable_doesMiddlewareMatch as matches } from "next/experimental/testing/server.js";
import { config, proxy } from "../src/proxy.js";

const legacy = "agencia-pos.n2wanx.easypanel.host";
const primary = "pos.vcfashionschool.edu.bo";

function visit(path, { host = legacy, method = "GET", headers = {} } = {}) {
  const url = `https://${host}${path}`;
  const requestHeaders = { host, ...headers };
  if (!matches({ config, url, headers: requestHeaders })) return null;
  return proxy(new NextRequest(url, { method, headers: requestHeaders }));
}

test("legacy page visits preserve public links, filters and display sessions", () => {
  for (const path of [
    "/",
    "/login",
    "/ventas?sede=a&sede=b",
    "/pagar/test_123?ref=a%2Fb%2Bc",
    "/recibo/test-token",
    "/catalogo/test-code",
    "/cliente-display?session=test",
  ]) {
    const response = visit(path);
    assert.equal(response.status, 307);
    assert.equal(response.headers.get("location"), `https://${primary}${path}`);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  assert.equal(visit("/", { method: "HEAD" }).status, 307);
});

test("only the exact legacy host redirects", () => {
  for (const host of [primary, "localhost:3000", legacy.replace(".", "-")]) {
    assert.equal(visit("/login", { host }), null);
  }
});

test("existing integrations, assets and background requests stay on their origin", () => {
  for (const path of [
    "/api/auth/me",
    "/api/mcp",
    "/api/pos/sales",
    "/api/public/payment-links/test",
    "/_next/static/chunk.js",
    "/sounds/payment-success.mp3",
    "/icon.svg",
    "/appwrite.svg",
  ]) {
    assert.equal(visit(path), null, path);
  }
  assert.equal(visit("/ventas", { headers: { rsc: "1" } }), null);
  assert.equal(visit("/", { headers: { "next-action": "test" } }), null);
  assert.equal(visit("/", { method: "POST" }).headers.has("location"), false);
  const display = visit("/cliente-display?session=test", {
    headers: { "sec-fetch-site": "same-origin" },
  });
  assert.equal(display.headers.has("location"), false);
});

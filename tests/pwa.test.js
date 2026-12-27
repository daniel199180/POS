import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function json(file) {
  return JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
}

test("El manifiesto independiente cubre el inicio de sesión, la caja y la guía", () => {
  const app = json("../public/pos.webmanifest");
  const release = json("../package.json")
    .version.split(".")
    .slice(0, 2)
    .join(".");
  assert.equal(app.name, "POS " + release);
  assert.equal(app.display, "standalone");
  assert.equal(app.id, "/");
  assert.equal(app.start_url, "/");
  for (const route of [app.start_url, "/login", "/instalar", "/productos"]) {
    assert.ok(route.startsWith(app.scope));
  }
  for (const size of [192, 512]) {
    assert.ok(
      app.icons.some(
        (icon) =>
          icon.src === "/api/public/app-icon/" + size + ".png" &&
          icon.sizes === size + "x" + size,
      ),
    );
  }
});

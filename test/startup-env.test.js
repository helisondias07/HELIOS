"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEnvFileUnlessMock, allowEnvKeyImport } = require("../src/startup-env");

test("modo mock não carrega .env nem importa chaves do ambiente", () => {
  let loadCalls = 0;
  assert.equal(loadEnvFileUnlessMock({ HELIOS_MOCK: "1" }, () => { loadCalls += 1; }), false);
  assert.equal(loadCalls, 0);
  assert.equal(allowEnvKeyImport({ HELIOS_MOCK: "1" }), false);
});

test("modo normal mantém carregamento local do .env e importação habilitados", () => {
  let loadCalls = 0;
  assert.equal(loadEnvFileUnlessMock({}, () => { loadCalls += 1; }), true);
  assert.equal(loadCalls, 1);
  assert.equal(allowEnvKeyImport({}), true);
});

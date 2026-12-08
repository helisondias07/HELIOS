"use strict";

function loadEnvFileUnlessMock(env, load) {
  if (env && env.HELIOS_MOCK === "1") return false;
  load();
  return true;
}

function allowEnvKeyImport(env) {
  return !(env && env.HELIOS_MOCK === "1");
}

module.exports = { loadEnvFileUnlessMock, allowEnvKeyImport };

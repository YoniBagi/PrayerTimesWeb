import { log } from "./log.mjs";

const apps = [];

export function getApps() {
  return apps.slice();
}

export function cert(value) {
  return value;
}

export function initializeApp(_options, name = "[DEFAULT]") {
  const app = {
    name,
    async delete() {
      log(`delete ${name}`);
      const index = apps.indexOf(app);
      if (index >= 0) apps.splice(index, 1);
    },
  };
  apps.push(app);
  log(`init ${name}`);
  return app;
}

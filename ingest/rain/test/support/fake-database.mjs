import { log } from "./log.mjs";

export function getDatabase() {
  return {
    ref(path) {
      return {
        async get() {
          if (process.env.MOCK_ADMIN_FAIL === "get") {
            log(`get-fail ${path}`);
            throw new Error("mock read failed");
          }
          log(`get ${path}`);
          if (path === "/rain/computedAt") {
            return { val: () => new Date().toISOString() };
          }
          return { val: () => null };
        },
        async update() {
          if (process.env.MOCK_ADMIN_FAIL === "update") {
            log(`update-fail ${path}`);
            throw new Error("mock write failed");
          }
          log(`update ${path}`);
        },
      };
    },
  };
}

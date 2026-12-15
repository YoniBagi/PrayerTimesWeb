import { appendFileSync } from "node:fs";

export function log(line) {
  const file = process.env.MOCK_ADMIN_LOG;
  if (file) appendFileSync(file, `${line}\n`);
}

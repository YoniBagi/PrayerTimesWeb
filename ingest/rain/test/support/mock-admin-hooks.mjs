const fakeApp = new URL("./fake-app.mjs", import.meta.url).href;
const fakeDatabase = new URL("./fake-database.mjs", import.meta.url).href;
const fakeCkan = new URL("./fake-ckan.mjs", import.meta.url).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "firebase-admin/app") {
    return { shortCircuit: true, url: fakeApp };
  }
  if (specifier === "firebase-admin/database") {
    return { shortCircuit: true, url: fakeDatabase };
  }
  const parent = context.parentURL ?? "";
  const fromSeed = parent.includes("/src/seed.ts");
  const isCkan = specifier === "./ckan.ts" || specifier.endsWith("/ckan.ts");
  if (fromSeed && isCkan) {
    return { shortCircuit: true, url: fakeCkan };
  }
  return nextResolve(specifier, context);
}

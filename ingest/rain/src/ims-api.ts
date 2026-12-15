/** Placeholder until an IMS API token is available. The token is never logged. */
export async function imsApiUnavailable(env: NodeJS.ProcessEnv): Promise<never> {
  const token = env.IMS_API_TOKEN;
  if (typeof token === "string" && token.trim() !== "") {
    throw new Error("IMS API provider is not implemented yet.");
  }
  throw new Error("IMS API provider is not implemented yet. IMS_API_TOKEN is not set.");
}

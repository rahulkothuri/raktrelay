import { createClient } from "@aws-amplifygen3/backend-client-js";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Db = ReturnType<typeof createClient<any>>;
let admin: Db | undefined;

/** Full-access client signed with the server's AWS role. Server code only: it bypasses row level security. */
export function adminDb(): Db {
  return (admin ??= createClient<any>(process.env.AMPLIFY_BACKEND_URL!, { awsCredentialsProvider: fromNodeProviderChain() }));
}
/** Acts as the signed-in person, so the database itself refuses anyone else's rows. */
export const userDb = (jwt: string): Db =>
  createClient<any>(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!, { webTokenProvider: () => jwt });

/** Unwraps a query or throws, so a database failure never looks like an empty answer. */
export async function must<T>(q: PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw new Error(`db ${error.code ?? ""} ${error.message ?? ""}`.trim());
  return data as T;
}

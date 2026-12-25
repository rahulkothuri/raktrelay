import { createHash, createHmac, randomUUID, type BinaryLike, type Hash, type Hmac } from "node:crypto";
import { SignatureV4 } from "@smithy/signature-v4";
import type { AwsCredentialIdentity, AwsCredentialIdentityProvider, SourceData } from "@smithy/types";

class Sha256 {
  private h: Hash | Hmac;
  constructor(private secret?: SourceData) { this.h = this.fresh(); }
  private fresh() { return this.secret ? createHmac("sha256", bytes(this.secret)) : createHash("sha256"); }
  update(d: SourceData) { this.h.update(bytes(d)); }
  async digest() { return new Uint8Array(this.h.digest()); }
  reset() { this.h = this.fresh(); }
}
const bytes = (d: SourceData): BinaryLike => (typeof d === "string" ? d : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d));

const ISSUED = "X-Amzn-Bedrock-AgentCore-Runtime-Custom-Issued", LASTS = 60_000;
/** AWS accepts a signed address for longer than we ask, so the helper checks its age too. The time is part of what is signed. */
export function fresh(headers: Record<string, string | string[] | undefined>, now = Date.now()) {
  const at = Number(headers[ISSUED.toLowerCase()] ?? NaN);
  return now - at < LASTS && at - now < 10_000;
}

/** A private address for one conversation. It works for a minute and only for the voice helper. */
export async function talkLink(arn: string, credentials: AwsCredentialIdentity | AwsCredentialIdentityProvider, now = new Date()): Promise<string> {
  const region = arn.split(":")[3]!, hostname = `bedrock-agentcore.${region}.amazonaws.com`;
  const signer = new SignatureV4({ service: "bedrock-agentcore", region, credentials, sha256: Sha256 as never });
  const r = await signer.presign({
    method: "GET", protocol: "https:", hostname, path: `/runtimes/${encodeURIComponent(arn)}/ws`, headers: { host: hostname },
    query: { "X-Amzn-Bedrock-AgentCore-Runtime-Session-Id": `${randomUUID()}-voice`, [ISSUED]: String(now.getTime()) },
  }, { expiresIn: 60, signingDate: now });
  return `wss://${hostname}${r.path}?${Object.entries(r.query ?? {}).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join("&")}`;
}

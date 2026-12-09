// Minimal AWS SigV4 GET signer for Pix4Dcloud's S3 outputs.
// Pix4Dcloud hands any anonymous visitor of a public share 12 h STS credentials:
//   GET https://cloud.pix4d.com/project/api/v3/projects/<id>/s3_credentials/?shareToken=<public share token>
// A proxy can call that, then sign each S3 GET. Credentials are never stored or printed.
import { createHash, createHmac } from "node:crypto";
const h = (s) => createHash("sha256").update(s).digest("hex");
const hm = (k, s) => createHmac("sha256", k).update(s).digest();
export async function pix4dCreds(projectId, shareToken) {
  const r = await fetch(`https://cloud.pix4d.com/project/api/v3/projects/${projectId}/s3_credentials/?shareToken=${shareToken}`);
  if (!r.ok) throw new Error("creds " + r.status);
  return r.json();
}
export function signedUrl(c, key, expires = 3600) {
  const host = `${c.bucket}.s3.${c.region}.amazonaws.com`;
  const now = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  const day = now.slice(0, 8), scope = `${day}/${c.region}/s3/aws4_request`;
  const path = "/" + key.split("/").map(encodeURIComponent).join("/");
  const q = { "X-Amz-Algorithm": "AWS4-HMAC-SHA256", "X-Amz-Credential": `${c.access_key}/${scope}`, "X-Amz-Date": now, "X-Amz-Expires": String(expires), "X-Amz-Security-Token": c.session_token, "X-Amz-SignedHeaders": "host" };
  const qs = Object.keys(q).sort().map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(q[k])}`).join("&");
  const creq = ["GET", path, qs, `host:${host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const sts = ["AWS4-HMAC-SHA256", now, scope, h(creq)].join("\n");
  let k = hm("AWS4" + c.secret_key, day); k = hm(k, c.region); k = hm(k, "s3"); k = hm(k, "aws4_request");
  return `https://${host}${path}?${qs}&X-Amz-Signature=${createHmac("sha256", k).update(sts).digest("hex")}`;
}

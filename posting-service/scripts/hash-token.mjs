import { createHash, randomBytes } from "node:crypto";

const token = `bp_${randomBytes(32).toString("base64url")}`;
const hash = createHash("sha256").update(token).digest("hex");

console.log(`Raw token (store on phone and in a password manager; never commit):\n${token}\n`);
console.log(`Worker secret POSTING_TOKEN_SHA256:\n${hash}`);

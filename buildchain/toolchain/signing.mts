/**
 * @file buildchain/toolchain/signing.mts
 * @description Zero-dependency Ed25519 cryptographic signing and verification
 * for Awesome-OS data-only `prebuilt/manifest` files using Node's built-in
 * `node:crypto` module.
 */
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
  type KeyObject,
} from 'node:crypto';

export interface SigningKeyPair {
  publicKeyPem: string;
  privateKeyPem: string;
  keyId: string;
}

export interface SignedPrebuiltManifest {
  signatureHex: string;
  keyId: string;
  signedAt: string;
  payloadSha256: string;
}

function computeKeyId(key: KeyObject): string {
  const publicKey = key.type === 'public' ? key : createPublicKey(key);
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
  return createHash('sha256').update(spkiDer).digest('hex').slice(0, 16);
}

export function generateSigningKeyPair(): SigningKeyPair {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const keyId = computeKeyId(publicKey);
  return { publicKeyPem, privateKeyPem, keyId };
}

export function signPrebuiltManifest(
  manifestText: string,
  privateKeyPem: string,
): SignedPrebuiltManifest {
  const payload = Buffer.from(manifestText, 'utf8');
  const payloadSha256 = createHash('sha256').update(payload).digest('hex');
  const privateKey = createPrivateKey(privateKeyPem);
  const signatureHex = sign(null, payload, privateKey).toString('hex');
  const keyId = computeKeyId(privateKey);
  const signedAt = new Date().toISOString();
  return { signatureHex, keyId, signedAt, payloadSha256 };
}

export function verifyPrebuiltManifestSignature(
  manifestText: string,
  signatureHex: string,
  publicKeyPem: string,
): boolean {
  if (!/^[0-9a-fA-F]{128}$/.test(signatureHex)) {
    return false;
  }
  try {
    const payload = Buffer.from(manifestText, 'utf8');
    const signature = Buffer.from(signatureHex, 'hex');
    const publicKey = createPublicKey(publicKeyPem);
    return verify(null, payload, publicKey, signature);
  } catch {
    return false;
  }
}

import crypto from 'crypto';

interface ObjectStorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

function getStorageConfig(): ObjectStorageConfig | null {
  const bucket = process.env.S3_BUCKET || process.env.OBJECT_STORAGE_BUCKET;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID || process.env.OBJECT_STORAGE_ACCESS_KEY_ID;
  const secretAccessKey =
    process.env.S3_SECRET_ACCESS_KEY || process.env.OBJECT_STORAGE_SECRET_ACCESS_KEY;

  if (!bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }

  const region = process.env.S3_REGION || process.env.OBJECT_STORAGE_REGION || 'us-east-1';
  const rawEndpoint =
    process.env.S3_ENDPOINT ||
    process.env.OBJECT_STORAGE_ENDPOINT ||
    `https://s3.${region}.amazonaws.com`;
  const endpoint = rawEndpoint.replace(/\/+$/, '');
  const forcePathStyle =
    process.env.S3_FORCE_PATH_STYLE !== undefined
      ? process.env.S3_FORCE_PATH_STYLE === 'true'
      : Boolean(process.env.S3_ENDPOINT || process.env.OBJECT_STORAGE_ENDPOINT);

  return {
    endpoint,
    region,
    bucket,
    accessKeyId,
    secretAccessKey,
    forcePathStyle,
  };
}

export function isObjectStorageConfigured(): boolean {
  return getStorageConfig() !== null;
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function getSignatureKey(secretKey: string, dateStamp: string, region: string, service: string): Buffer {
  const kDate = hmacSha256(`AWS4${secretKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  return hmacSha256(kService, 'aws4_request');
}

function encodeRfc3986Path(key: string): string {
  return key
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function buildTargetUrl(config: ObjectStorageConfig, key: string): { url: URL; canonicalUri: string } {
  const base = new URL(config.endpoint);
  const encodedKey = encodeRfc3986Path(key.replace(/^\/+/, ''));

  if (config.forcePathStyle) {
    const basePath = base.pathname.replace(/\/+$/, '');
    const canonicalUri = `${basePath}/${encodeURIComponent(config.bucket)}/${encodedKey}`;
    const url = new URL(`${base.origin}${canonicalUri}`);
    return { url, canonicalUri };
  }

  const virtualHost = `${config.bucket}.${base.host}`;
  const canonicalUri = `/${encodedKey}`;
  const url = new URL(`${base.protocol}//${virtualHost}${canonicalUri}`);
  return { url, canonicalUri };
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

/**
 * Uploads a file buffer to an S3-compatible object storage bucket using AWS SigV4.
 */
export async function uploadToObjectStorage(params: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<{ key: string }> {
  const config = getStorageConfig();
  if (!config) {
    throw new Error('Object storage is not configured.');
  }

  const { url, canonicalUri } = buildTargetUrl(config, params.key);
  const { amzDate, dateStamp } = formatAmzDate(new Date());
  const payloadHash = sha256Hex(params.body);

  const canonicalHeaders =
    `content-type:${params.contentType}\n` +
    `host:${url.host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = getSignatureKey(config.secretAccessKey, dateStamp, config.region, 's3');
  const signature = hmacSha256(signingKey, stringToSign).toString('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(url.toString(), {
    method: 'PUT',
    headers: {
      'Content-Type': params.contentType,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: authorization,
    },
    body: new Uint8Array(params.body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`Object storage upload failed (${res.status}): ${errText}`);
  }

  return { key: params.key };
}

/**
 * Generates an AWS SigV4 presigned GET URL for private object access.
 */
export function getSignedDownloadUrl(key: string, expiresInSeconds = 300): string {
  const config = getStorageConfig();
  if (!config) {
    throw new Error('Object storage is not configured.');
  }

  const { url, canonicalUri } = buildTargetUrl(config, key);
  const { amzDate, dateStamp } = formatAmzDate(new Date());
  const credentialScope = `${dateStamp}/${config.region}/s3/aws4_request`;

  const queryParams = new URLSearchParams({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${config.accessKeyId}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresInSeconds),
    'X-Amz-SignedHeaders': 'host',
  });

  // Sort query parameters lexicographically as required by SigV4
  const sortedEntries = Array.from(queryParams.entries()).sort(([a], [b]) => a.localeCompare(b));
  const canonicalQueryString = sortedEntries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

  const canonicalRequest = [
    'GET',
    canonicalUri,
    canonicalQueryString,
    `host:${url.host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = getSignatureKey(config.secretAccessKey, dateStamp, config.region, 's3');
  const signature = hmacSha256(signingKey, stringToSign).toString('hex');

  return `${url.origin}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
}

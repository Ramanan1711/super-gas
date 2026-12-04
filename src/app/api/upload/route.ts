import { NextRequest } from 'next/server';
import path from 'path';
import fs from 'fs/promises';
import crypto from 'crypto';
import { withApiHandler, requireAuth, getPartnerForUser } from '@/lib/api-middleware';
import { successResponse, badRequestResponse, errorResponse } from '@/lib/api-response';
import {
  isObjectStorageConfigured,
  uploadToObjectStorage,
  getSignedDownloadUrl,
} from '@/lib/object-storage';

const MAX_FILE_SIZE =
  process.env.VERCEL === '1' ? 4 * 1024 * 1024 : 10 * 1024 * 1024; // 4MB on Vercel (4.5MB platform cap), 10MB otherwise

const ALLOWED_MIME_TYPES = new Map<string, string>([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['application/pdf', '.pdf'],
]);

function matchesMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (mimeType === 'image/jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buf.length >= 4 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mimeType === 'application/pdf') {
    return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  return false;
}

export const POST = withApiHandler(async (req: NextRequest) => {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const contentType = req.headers.get('content-type') || '';
  if (!contentType.includes('multipart/form-data')) {
    return badRequestResponse('Content-Type must be multipart/form-data');
  }

  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  const folder = (formData.get('folder') as string)?.trim().toLowerCase() || 'general';

  if (!file) {
    return badRequestResponse("No file uploaded. Please provide a file in the 'file' field.");
  }

  // 1. Validate file size
  if (file.size > MAX_FILE_SIZE) {
    const limitMb = Math.round(MAX_FILE_SIZE / (1024 * 1024));
    return badRequestResponse(
      `File size (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds the maximum limit of ${limitMb} MB.`
    );
  }

  if (file.size === 0) {
    return badRequestResponse('Uploaded file is empty (0 bytes).');
  }

  // 2. Validate MIME type
  const mimeType = file.type.toLowerCase();
  const allowedExtension = ALLOWED_MIME_TYPES.get(mimeType);

  if (!allowedExtension) {
    return badRequestResponse(
      `Unsupported file type '${file.type}'. Allowed types: JPG, PNG, WEBP, and PDF.`
    );
  }

  // 3. Determine file extension and sanitize
  const originalName = file.name || `upload${allowedExtension}`;
  const extFromName = path.extname(originalName).toLowerCase();
  const finalExt = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'].includes(extFromName)
    ? extFromName
    : allowedExtension;

  // 4. Generate unique, collision-proof filename
  const timestamp = Date.now();
  const randomSuffix = crypto.randomBytes(4).toString('hex');
  const safeBaseName = path
    .basename(originalName, extFromName)
    .replace(/[^a-zA-Z0-9-_]/g, '_')
    .slice(0, 30);
  const partner =
    auth.user.role === 'DELIVERY_PARTNER' ? await getPartnerForUser(auth.user.id) : null;
  const ownerPrefix = partner?.partnerCode ? `${partner.partnerCode}_` : '';
  const uniqueFilename = `${ownerPrefix}${safeBaseName}_${timestamp}_${randomSuffix}${finalExt}`;

  // 5. Read file buffer and verify magic bytes match declared MIME type
  const buffer = Buffer.from(await file.arrayBuffer());
  if (!matchesMagicBytes(buffer, mimeType)) {
    return badRequestResponse(
      `File content does not match declared type '${file.type}'.`
    );
  }
  const targetSubfolder = ['receipts', 'documents', 'kyc', 'general'].includes(folder)
    ? folder
    : 'general';

  // 6. Upload to S3-compatible object storage when configured (or local disk in dev)
  const objectKey = `${targetSubfolder}/${uniqueFilename}`;
  const fileUrl = `/uploads/${targetSubfolder}/${uniqueFilename}`;

  if (isObjectStorageConfigured()) {
    await uploadToObjectStorage({
      key: objectKey,
      body: buffer,
      contentType: mimeType,
    });

    const signedUrl = getSignedDownloadUrl(objectKey, 300);
    return successResponse(
      {
        url: fileUrl,
        fileUrl,
        signedUrl,
        storage: 's3',
        objectKey,
        filename: uniqueFilename,
        originalName,
        mimeType,
        size: file.size,
        folder: targetSubfolder,
        uploadedAt: new Date().toISOString(),
      },
      201
    );
  }

  if (
    process.env.NODE_ENV === 'production' &&
    process.env.REQUIRE_OBJECT_STORAGE === 'true'
  ) {
    return errorResponse(
      'Cloud object storage is not configured (set S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, and S3_ENDPOINT).',
      'STORAGE_NOT_CONFIGURED',
      503
    );
  }

  // On Vercel (ephemeral read-only filesystem) without S3, store as a bounded inline data URI
  // so receipts, profile photos, and KYC/PUC attachments persist in Postgres without 503 failures.
  if (process.env.VERCEL === '1') {
    const MAX_INLINE_BYTES = 4 * 1024 * 1024;
    if (buffer.length > MAX_INLINE_BYTES) {
      return errorResponse(
        'File exceeds 4 MB inline upload limit when cloud S3 storage is not configured.',
        'PAYLOAD_TOO_LARGE',
        413
      );
    }
    const dataUri = `data:${mimeType};base64,${buffer.toString('base64')}`;
    return successResponse(
      {
        url: dataUri,
        fileUrl: dataUri,
        storage: 'inline-db',
        filename: uniqueFilename,
        originalName,
        mimeType,
        size: file.size,
        folder: targetSubfolder,
        uploadedAt: new Date().toISOString(),
      },
      201
    );
  }

  if (process.env.NODE_ENV === 'production') {
    console.warn(
      '[Upload] S3 object storage is not configured; falling back to local disk storage under storage/uploads.'
    );
  }

  const uploadDir = path.join(process.cwd(), 'storage', 'uploads', targetSubfolder);
  await fs.mkdir(uploadDir, { recursive: true });
  const filePath = path.join(uploadDir, uniqueFilename);
  await fs.writeFile(filePath, buffer);

  return successResponse(
    {
      url: fileUrl,
      fileUrl,
      storage: 'local',
      filename: uniqueFilename,
      originalName,
      mimeType,
      size: file.size,
      folder: targetSubfolder,
      uploadedAt: new Date().toISOString(),
    },
    201
  );
});

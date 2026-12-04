import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs/promises';
import { prisma } from '@/lib/prisma';
import { requireAuth, getPartnerForUser } from '@/lib/api-middleware';
import { isObjectStorageConfigured, getSignedDownloadUrl } from '@/lib/object-storage';

const MIME_MAP: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
};

const SAFE_DATA_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);

const ALLOWED_FOLDERS = new Set(['receipts', 'documents', 'kyc', 'general']);

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const { path: segments } = await context.params;
  if (!segments || segments.length < 2) {
    return new NextResponse('Not found', { status: 404 });
  }

  const hasUnsafeSegment = segments.some(
    (seg) => !seg || seg === '.' || seg === '..' || seg.includes('/') || seg.includes('\\') || seg.includes('\0')
  );
  if (hasUnsafeSegment || !ALLOWED_FOLDERS.has(segments[0])) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  const objectKey = segments.join('/');
  const filename = segments[segments.length - 1];
  let partnerIdForDriver: string | null = null;

  if (auth.user.role === 'DELIVERY_PARTNER') {
    const partner = await getPartnerForUser(auth.user.id);
    if (!partner) {
      return new NextResponse('Forbidden', { status: 403 });
    }
    partnerIdForDriver = partner.id;
    const [ownedDoc, ownedExpense] = await Promise.all([
      prisma.partnerDocument.findFirst({
        where: { partnerId: partner.id, fileUrl: { endsWith: `/${objectKey}` } },
        select: { id: true },
      }),
      prisma.expenseClaim.findFirst({
        where: { partnerId: partner.id, receiptUrl: { endsWith: `/${objectKey}` } },
        select: { id: true },
      }),
    ]);
    const isOwnNamedFile =
      segments.includes(partner.partnerCode) ||
      filename.startsWith(`${partner.partnerCode}-`) ||
      filename.startsWith(`${partner.partnerCode}_`);
    if (!ownedDoc && !ownedExpense && !isOwnNamedFile) {
      return new NextResponse('Forbidden', { status: 403 });
    }
  }

  // 1. Serve via short-lived signed URL when S3-compatible object storage is configured
  if (isObjectStorageConfigured()) {
    const signedUrl = getSignedDownloadUrl(objectKey, 300);
    return NextResponse.redirect(signedUrl, {
      status: 302,
      headers: {
        'Cache-Control': 'private, no-store',
      },
    });
  }

  const ext = path.extname(filename).toLowerCase();
  const contentType = MIME_MAP[ext] || 'application/octet-stream';

  // 2. Fallback to local filesystem (storage/uploads first, then legacy public/uploads) with path traversal guard
  const localRoots = [
    path.resolve(process.cwd(), 'storage', 'uploads'),
    path.resolve(process.cwd(), 'public', 'uploads'),
  ];
  for (const uploadsRoot of localRoots) {
    try {
      const localFilePath = path.resolve(uploadsRoot, ...segments);
      if (localFilePath.startsWith(uploadsRoot + path.sep)) {
        const fileBuffer = await fs.readFile(localFilePath);
        return new NextResponse(fileBuffer, {
          status: 200,
          headers: {
            'Content-Type': contentType,
            'Content-Disposition': `inline; filename="${filename.replace(/"/g, '')}"`,
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'private, max-age=3600',
          },
        });
      }
    } catch {
      // Try next local root
    }
  }

  // 3. Try looking up in database by claim receiptUrl or partnerDocument fileUrl matching this objectKey
  try {
    const [claim, partnerDoc] = await Promise.all([
      prisma.expenseClaim.findFirst({
        where: {
          ...(partnerIdForDriver ? { partnerId: partnerIdForDriver } : {}),
          receiptUrl: { endsWith: `/${objectKey}` },
        },
        orderBy: { createdAt: 'desc' },
        select: { receiptUrl: true },
      }),
      prisma.partnerDocument.findFirst({
        where: {
          ...(partnerIdForDriver ? { partnerId: partnerIdForDriver } : {}),
          fileUrl: { endsWith: `/${objectKey}` },
        },
        orderBy: { createdAt: 'desc' },
        select: { fileUrl: true },
      }),
    ]);

    const rawDataUri = claim?.receiptUrl || partnerDoc?.fileUrl;
    if (rawDataUri && rawDataUri.startsWith('data:')) {
      const match = rawDataUri.match(/^data:([^;]+);base64,(.+)$/);
      if (match && SAFE_DATA_MIMES.has(match[1].toLowerCase())) {
        const mime = match[1].toLowerCase();
        const dataBuffer = Buffer.from(match[2], 'base64');
        return new NextResponse(dataBuffer, {
          status: 200,
          headers: {
            'Content-Type': mime,
            'Content-Disposition': `inline; filename="${filename.replace(/"/g, '')}"`,
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'private, max-age=31536000, immutable',
          },
        });
      }
    }
  } catch (err) {
    console.warn('Could not serve upload from DB fallback:', err);
  }

  return new NextResponse('File Not Found', { status: 404 });
}

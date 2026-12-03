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
  '.svg': 'image/svg+xml',
};

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const auth = await requireAuth(req);
  if (!auth.authorized) return auth.response;

  const { path: segments } = await context.params;
  if (!segments || segments.length === 0) {
    return new NextResponse('Not found', { status: 404 });
  }

  const objectKey = segments.join('/');

  if (auth.user.role === 'DELIVERY_PARTNER') {
    const partner = await getPartnerForUser(auth.user.id);
    if (!partner) {
      return new NextResponse('Forbidden', { status: 403 });
    }
    const isGeneralUpload = segments[0] === 'general';
    if (!isGeneralUpload) {
      const [ownedDoc, ownedExpense] = await Promise.all([
        prisma.partnerDocument.findFirst({
          where: { partnerId: partner.id, fileUrl: { endsWith: objectKey } },
          select: { id: true },
        }),
        prisma.expenseClaim.findFirst({
          where: { partnerId: partner.id, receiptUrl: { endsWith: objectKey } },
          select: { id: true },
        }),
      ]);
      if (!ownedDoc && !ownedExpense) {
        return new NextResponse('Forbidden', { status: 403 });
      }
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

  const filename = segments[segments.length - 1];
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
            'Cache-Control': 'private, max-age=3600',
          },
        });
      }
    } catch {
      // Try next local root
    }
  }

  // 2. Try looking up in database by claim receiptUrl containing this filename
  try {
    const claim = await prisma.expenseClaim.findFirst({
      where: {
        receiptUrl: { contains: filename },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (claim?.receiptUrl && claim.receiptUrl.startsWith('data:')) {
      const match = claim.receiptUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        const mime = match[1];
        const dataBuffer = Buffer.from(match[2], 'base64');
        return new NextResponse(dataBuffer, {
          status: 200,
          headers: {
            'Content-Type': mime,
            'Cache-Control': 'public, max-age=31536000, immutable',
          },
        });
      }
    }
  } catch (err) {
    console.warn('Could not serve upload from DB fallback:', err);
  }

  return new NextResponse('File Not Found', { status: 404 });
}

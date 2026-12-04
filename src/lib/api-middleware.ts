import { NextRequest, NextResponse } from 'next/server';
import { ZodError, type ZodSchema } from 'zod';
import { Prisma, UserRole } from '@prisma/client';
import { prisma } from './prisma';
import { verifySessionToken, computePasswordVersion } from './session';
import {
  getApiPermissionForRequest,
  hasPageAccess,
  normalizeAllowedPages,
} from './admin-permissions';
import {
  errorResponse,
  badRequestResponse,
  notFoundResponse,
  conflictResponse,
  unauthorizedResponse,
  forbiddenResponse,
} from './api-response';

export interface AuthUser {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  role: UserRole;
  allowedPages: string[] | null;
  isActive: boolean;
}

/**
 * Resolves the authenticated user from request session cookies or Authorization header.
 * Validates cryptographic signature of the token and checks existence and active status in the database.
 * Does NOT trust unverified plaintext cookies.
 */
export async function getAuthenticatedUser(req: NextRequest): Promise<AuthUser | null> {
  const cookieToken = req.cookies.get('auth_token')?.value;
  const authHeader = req.headers.get('authorization') || '';

  let token = cookieToken;
  if (!token && authHeader.startsWith('Bearer ')) {
    token = authHeader.replace('Bearer ', '').trim();
  }

  let session = null;
  try {
    session = await verifySessionToken(token);
  } catch (err) {
    console.error('[Auth] Session verification error:', err);
    return null;
  }
  if (!session?.userId) {
    return null;
  }

  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        allowedPages: true,
        isActive: true,
        passwordHash: true,
      },
    });
    if (dbUser && dbUser.isActive && session.role === dbUser.role) {
      if (dbUser.passwordHash) {
        const expectedPwdVer = await computePasswordVersion(dbUser.passwordHash);
        if (!session.pwdVer || session.pwdVer !== expectedPwdVer) {
          return null;
        }
      }
      return {
        id: dbUser.id,
        name: dbUser.name,
        email: dbUser.email,
        phone: dbUser.phone,
        role: dbUser.role,
        allowedPages: normalizeAllowedPages(dbUser.allowedPages),
        isActive: dbUser.isActive,
      } as AuthUser;
    }
  } catch (err) {
    console.error('[Auth] getAuthenticatedUser DB error:', err);
  }

  return null;
}

/**
 * Guard ensuring the caller is authenticated (any active role).
 */
export async function requireAuth(req: NextRequest): Promise<
  { authorized: true; user: AuthUser } | { authorized: false; response: NextResponse }
> {
  const user = await getAuthenticatedUser(req);

  if (!user || !user.isActive) {
    return {
      authorized: false,
      response: unauthorizedResponse('Authentication required. Please sign in.'),
    };
  }

  if (user.role === UserRole.ADMIN) {
    const requiredPermission = getApiPermissionForRequest(req.nextUrl.pathname, req.method);
    if (
      requiredPermission &&
      !hasPageAccess(user.role, user.allowedPages, requiredPermission)
    ) {
      return {
        authorized: false,
        response: forbiddenResponse(
          'Access denied. You do not have permission to access this module.'
        ),
      };
    }
  }

  return { authorized: true, user };
}

/**
 * Resolves the DeliveryPartner profile linked to an authenticated user.
 */
export async function getPartnerForUser(userId: string) {
  return prisma.deliveryPartner.findUnique({
    where: { userId },
    select: {
      id: true,
      partnerCode: true,
      name: true,
      assignedVehicleId: true,
      depotId: true,
      assignedVehicle: {
        select: { id: true, regNumber: true, model: true },
      },
    },
  });
}

/**
 * Guard ensuring the caller is authenticated and possesses ADMIN or SUPER_ADMIN role.
 */
export async function requireAdmin(req: NextRequest): Promise<
  { authorized: true; user: AuthUser } | { authorized: false; response: NextResponse }
> {
  const user = await getAuthenticatedUser(req);

  if (!user || !user.isActive) {
    return {
      authorized: false,
      response: unauthorizedResponse('Authentication required. Please sign in with an administrator account.'),
    };
  }

  if (user.role !== UserRole.ADMIN && user.role !== UserRole.SUPER_ADMIN) {
    return {
      authorized: false,
      response: forbiddenResponse('Access denied. Administrator privileges required.'),
    };
  }

  if (user.role === UserRole.ADMIN) {
    const requiredPermission = getApiPermissionForRequest(req.nextUrl.pathname, req.method);
    if (
      requiredPermission &&
      !hasPageAccess(user.role, user.allowedPages, requiredPermission)
    ) {
      return {
        authorized: false,
        response: forbiddenResponse(
          'Access denied. You do not have permission to access this module.'
        ),
      };
    }
  }

  return { authorized: true, user };
}

/**
 * Guard ensuring the caller is authenticated and possesses SUPER_ADMIN role.
 */
export async function requireSuperAdmin(req: NextRequest): Promise<
  { authorized: true; user: AuthUser } | { authorized: false; response: NextResponse }
> {
  const user = await getAuthenticatedUser(req);

  if (!user || !user.isActive) {
    return {
      authorized: false,
      response: unauthorizedResponse('Authentication required. Please sign in with a Super Admin account.'),
    };
  }

  if (user.role !== UserRole.SUPER_ADMIN) {
    return {
      authorized: false,
      response: forbiddenResponse('Access denied. Super Admin privileges required.'),
    };
  }

  return { authorized: true, user };
}

export type RouteContext = {
  params: Promise<Record<string, string | string[]>>;
};

export type RouteHandler = (
  req: NextRequest,
  context: RouteContext
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
) => Promise<NextResponse<any>> | NextResponse<any>;

/**
 * Higher-order function that wraps Next.js App Router API handlers with:
 * 1. Centralized exception catching
 * 2. Zod validation error formatting
 * 3. Prisma database error code mapping
 */
export function withApiHandler(handler: RouteHandler): (
  req: NextRequest,
  context: RouteContext
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
) => Promise<NextResponse<any>> {
  return async (req: NextRequest, context: RouteContext) => {
    try {
      return await handler(req, context);
    } catch (err: unknown) {
      console.error(`[API Error] [${req.method}] ${req.nextUrl.pathname}:`, err);

      // Handle Zod Schema Validation Errors
      if (err instanceof ZodError) {
        const fieldErrors = err.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
          rule: issue.code,
        }));
        return badRequestResponse('Validation failed', fieldErrors);
      }

      // Handle Prisma Database Errors
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        switch (err.code) {
          case 'P2002': {
            const target = (err.meta?.target as string[])?.join(', ') || 'field';
            return conflictResponse(`A record with this ${target} already exists.`, {
              code: err.code,
              fields: err.meta?.target,
            });
          }
          case 'P2025':
            return notFoundResponse('The requested record');
          case 'P2003':
            return badRequestResponse('Foreign key relation constraint failed', {
              field: err.meta?.field_name,
            });
          default:
            return errorResponse(
              `Database operation failed (${err.code})`,
              'DATABASE_ERROR',
              500,
              { code: err.code }
            );
        }
      }

      // Handle generic standard errors without leaking internal error details
      if (err instanceof Error) {
        return errorResponse(
          'An internal server error occurred. Please try again later.',
          'INTERNAL_SERVER_ERROR',
          500
        );
      }

      return errorResponse('An unexpected server error occurred', 'UNKNOWN_ERROR', 500);
    }
  };
}

/**
 * Validates request JSON body against a Zod schema
 */
export async function validateBody<T>(req: NextRequest, schema: ZodSchema<T>): Promise<T> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new ZodError([
      {
        code: 'custom',
        path: ['body'],
        message: 'Invalid JSON request payload',
      },
    ]);
  }
  return schema.parse(body);
}

/**
 * Validates query search params against a Zod schema
 */
export function validateQueryParams<T>(req: NextRequest, schema: ZodSchema<T>): T {
  const params: Record<string, string> = {};
  req.nextUrl.searchParams.forEach((val, key) => {
    params[key] = val;
  });
  return schema.parse(params);
}

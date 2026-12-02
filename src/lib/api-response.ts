import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';

function isDecimalLike(value: unknown): value is { toNumber: () => number } {
  if (Prisma.Decimal.isDecimal(value)) return true;
  return (
    typeof value === 'object' &&
    value !== null &&
    'd' in value &&
    'e' in value &&
    's' in value &&
    typeof (value as { toNumber?: unknown }).toNumber === 'function'
  );
}

/**
 * Recursively converts Prisma.Decimal instances to JS numbers before JSON serialization
 * so monetary values are serialized as numbers instead of strings.
 */
export function normalizeDecimals<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Date) {
    return value;
  }
  if (isDecimalLike(value)) {
    return value.toNumber() as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeDecimals(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = normalizeDecimals(v);
  }
  return out as T;
}

export interface ApiPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiResponsePayload<T = unknown> {
  success: boolean;
  data?: T;
  error?: ApiErrorDetail;
  pagination?: ApiPagination;
  timestamp: string;
}

/**
 * Creates a standardized successful JSON response
 */
export function successResponse<T>(
  data: T,
  statusCode = 200,
  pagination?: ApiPagination,
  headers?: HeadersInit
): NextResponse<ApiResponsePayload<T>> {
  return NextResponse.json(
    {
      success: true,
      data: normalizeDecimals(data),
      ...(pagination ? { pagination } : {}),
      timestamp: new Date().toISOString(),
    },
    {
      status: statusCode,
      headers,
    }
  );
}

/**
 * Creates a standardized error JSON response
 */
export function errorResponse(
  message: string,
  code = 'INTERNAL_SERVER_ERROR',
  statusCode = 500,
  details?: unknown,
  headers?: HeadersInit
): NextResponse<ApiResponsePayload<null>> {
  return NextResponse.json(
    {
      success: false,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
      timestamp: new Date().toISOString(),
    },
    {
      status: statusCode,
      headers,
    }
  );
}

/**
 * Standard 400 Bad Request error
 */
export function badRequestResponse(
  message = 'Invalid request parameters',
  details?: unknown
) {
  return errorResponse(message, 'BAD_REQUEST', 400, details);
}

/**
 * Standard 401 Unauthorized error
 */
export function unauthorizedResponse(message = 'Authentication required') {
  return errorResponse(message, 'UNAUTHORIZED', 401);
}

/**
 * Standard 403 Forbidden error
 */
export function forbiddenResponse(message = 'Insufficient permissions') {
  return errorResponse(message, 'FORBIDDEN', 403);
}

/**
 * Standard 404 Not Found error
 */
export function notFoundResponse(resource = 'Resource') {
  return errorResponse(`${resource} not found`, 'NOT_FOUND', 404);
}

/**
 * Standard 409 Conflict error
 */
export function conflictResponse(message: string, details?: unknown) {
  return errorResponse(message, 'CONFLICT', 409, details);
}

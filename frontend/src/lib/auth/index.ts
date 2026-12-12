/**
 * Authentication module entry point.
 * token.ts     signing secret, session / socket tokens, link-token hashing
 * session.ts   reads and validates the session of a request (getSessionUser)
 * access.ts    account / client access rules (requireClientAccess, portal tokens)
 * requestAuth  passwords, login cookies and the full profile for /api/auth/me
 * Route handlers use requireSession() from "@/lib/api" for the 401 / 403 check.
 */
export {
  getJwtSecret,
  signSocketToken,
  isInternalRequest,
  getInternalApiSecret,
  type SessionPayload,
  hashToken,
  generateSecureToken,
  signSession,
  verifySession,
} from './token';

export { SESSION_COOKIE_NAME, getSessionUser } from './session';

export {
  NotFoundError,
  ForbiddenError,
  requireClientAccess,
  requireProjectAccess,
  employeeProjectWhere,
  requireAdmin,
  getClientByPortalToken,
  getAccessibleClients,
} from './access';

export {
  type AuthUser,
  hashPassword,
  verifyPassword,
  generateToken,
  getAuthUser,
  setAuthCookie,
  clearAuthCookie,
} from './requestAuth';

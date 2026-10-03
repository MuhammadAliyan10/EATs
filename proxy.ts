// proxy.ts
import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import type { UserRole, SessionPayload } from "@/lib/auth/session";

// Roles allowed in each portal segment
const PORTAL_ACL: Record<string, UserRole[]> = {
  "/super-admin": ["super-admin"],
  "/admin":   ["admin", "manager"],
  "/kitchen": ["kitchen", "admin"],
  "/waiter":  ["waiter", "admin"],
  "/rider":   ["rider", "admin"],
};

// Where each role lands after login
const ROLE_HOME: Record<UserRole, string> = {
  "super-admin": "/super-admin",
  admin:    "/admin/dashboard",
  manager:  "/admin/dashboard",
  kitchen:  "/kitchen",
  waiter:   "/waiter",
  rider:    "/rider",
  customer: "/",
};

const PUBLIC_PATHS = ["/platform/login", "/admin/login"];
const PUBLIC_PREFIXES = [
  "/api/",
  "/_next/",
  "/favicon.ico",
  "/icon.png",
];

function getJwtKey(): Uint8Array {
  const secret = process.env.JWT_SECRET ?? "";
  return new TextEncoder().encode(secret);
}

async function decodeSession(request: NextRequest): Promise<SessionPayload | null> {
  const token =
    request.cookies.get("cc_session")?.value ??
    request.cookies.get("cc_admin_session")?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getJwtKey(), { algorithms: ["HS256"] });
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}

function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.includes(pathname) || PUBLIC_PREFIXES.some((path) => pathname.startsWith(path));
}

function matchedPortal(pathname: string): string | null {
  for (const prefix of Object.keys(PORTAL_ACL)) {
    if (pathname.startsWith(prefix)) return prefix;
  }
  return null;
}

function redirectTo(request: NextRequest, dest: string): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = dest;
  return NextResponse.redirect(url);
}

function clearAndRedirect(request: NextRequest, dest: string): NextResponse {
  const res = redirectTo(request, dest);
  res.cookies.delete("cc_session");
  res.cookies.delete("cc_admin_session");
  return res;
}

function continueWithRequestPath(request: NextRequest): NextResponse {
  const headers = new Headers(request.headers);
  // Overwrite any client-supplied value; the Admin layout uses this only to
  // distinguish its public login child from protected Admin pages.
  headers.set("x-eats-request-pathname", request.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  if (isPublic(pathname)) {
    if (pathname === "/admin/login" || pathname === "/platform/login") {
      if (request.nextUrl.searchParams.has("clear_session")) {
        // Strip the query param and clear cookies
        const url = request.nextUrl.clone();
        url.searchParams.delete("clear_session");
        const res = NextResponse.redirect(url);
        res.cookies.delete("cc_session");
        res.cookies.delete("cc_admin_session");
        return res;
      }
      
      const session = await decodeSession(request);
      if (session && session.role !== "customer") {
        let dest = ROLE_HOME[session.role as UserRole];
        if (session.role === "super-admin") {
          dest = "/super-admin";
        } else if (session.role === "admin" || session.role === "manager") {
          dest = `/admin/dashboard`;
        }
        return redirectTo(request, dest);
      }
    }
    return continueWithRequestPath(request);
  }

  const portal = matchedPortal(pathname);
  if (!portal) return NextResponse.next();

  const session = await decodeSession(request);

  if (!session) {
    if (portal === "/super-admin") return clearAndRedirect(request, "/platform/login");
    return clearAndRedirect(request, "/admin/login");
  }

  const allowedRoles = PORTAL_ACL[portal];
  const userRole = session.role as UserRole;

  if (!allowedRoles.includes(userRole)) {
    let dest = ROLE_HOME[userRole];
    if (userRole === "super-admin") {
      dest = "/super-admin";
    } else if (userRole === "admin" || userRole === "manager") {
      dest = `/admin/dashboard`;
    }
    return redirectTo(request, dest);
  }

  // Redirect /admin to the proper tenant dashboard
  if (pathname === "/admin") {
    let dest = ROLE_HOME[userRole];
    if (userRole === "super-admin") {
      dest = "/super-admin";
    } else if (userRole === "admin" || userRole === "manager") {
      dest = `/admin/dashboard`;
    }
    return redirectTo(request, dest);
  }

  return continueWithRequestPath(request);
}

export const config = {
  matcher: [
    "/super-admin/:path*",
    "/admin/:path*",
    "/kitchen/:path*",
    "/waiter/:path*",
    "/rider/:path*",
  ],
};

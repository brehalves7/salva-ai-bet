import { NextResponse, type NextRequest } from "next/server";

// Checagem otimista: só verifica se existe cookie de sessão.
// A validação real (sessão no banco + role ADMIN) fica nos layouts
// src/app/dashboard/layout.tsx e src/app/admin/layout.tsx.
// O redirect de /login e /register para quem já está logado fica em
// src/app/(auth)/layout.tsx, que valida a sessão de verdade (um cookie
// expirado aqui causaria loop entre /login e /dashboard).
export function proxy(request: NextRequest) {
  const sessionCookie =
    request.cookies.get("better-auth.session_token") ||
    request.cookies.get("__Secure-better-auth.session_token");

  const { pathname, search } = request.nextUrl;
  const isProtectedRoute =
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/");

  if (isProtectedRoute && !sessionCookie) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};

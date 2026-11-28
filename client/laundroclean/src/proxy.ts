import { NextRequest, NextResponse } from "next/server";

const protectedRoutes = [
    "/admin",
    "/user",
    "/staff"
]

type TokenClaims = {
    type?: string;
    companyRoleTitle?: { title?: string } | string;
};

const readClaims = (token: string): TokenClaims | null => {
    try {
        const payload = token.split(".")[1];
        if (!payload) return null;
        return JSON.parse(atob(payload)) as TokenClaims;
    } catch {
        return null;
    }
};

const roleTitle = (claims: TokenClaims | null): string | null => {
    const role = claims?.companyRoleTitle;
    return typeof role === "string" ? role : role?.title ?? null;
};

export function proxy(request: NextRequest) {
    const token = request.cookies.get("accessToken")?.value;
    const pathname = request.nextUrl.pathname;
    const isProtected = protectedRoutes.some((route) => pathname.startsWith(route));

    if (!token && isProtected) {
        return NextResponse.redirect(new URL("/login", request.url));
    }

    if (token && isProtected) {
        const claims = readClaims(token);
        const type = claims?.type;
        const role = roleTitle(claims);

        if (pathname.startsWith("/admin") && (type !== "COMPANYUSER" || role !== "ADMIN")) {
            return NextResponse.redirect(new URL("/login", request.url));
        }
        if (pathname.startsWith("/user") && type !== "CLIENT") {
            return NextResponse.redirect(new URL("/login", request.url));
        }
        if (pathname.startsWith("/staff") && (type !== "COMPANYUSER" || role === "ADMIN")) {
            return NextResponse.redirect(new URL("/admin/dashboard", request.url));
        }
    }
}

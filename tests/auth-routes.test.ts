import { describe, it, expect, vi, beforeEach } from "vitest";

const mockSignInWithOAuth = vi.fn();
const mockExchangeCodeForSession = vi.fn();
const mockSignOut = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async (onCookieSet) => {
    return {
      auth: {
        signInWithOAuth: vi.fn().mockImplementation(async (opts) => {
          if (onCookieSet) {
            onCookieSet({
              name: "sb-mock-auth-token-code-verifier",
              value: "verifier_12345",
              options: { path: "/", httpOnly: true },
            });
          }
          return mockSignInWithOAuth(opts);
        }),
        exchangeCodeForSession: vi.fn().mockImplementation(async (code) => {
          if (onCookieSet) {
            onCookieSet({
              name: "sb-mock-auth-token",
              value: "session_token_abc",
              options: { path: "/", httpOnly: true },
            });
          }
          return mockExchangeCodeForSession(code);
        }),
        signOut: mockSignOut.mockResolvedValue({ error: null }),
      },
    };
  }),
}));

import { GET as authLoginGet } from "../app/auth/login/route";
import { GET as authCallbackGet } from "../app/auth/callback/route";
import { POST as authSignoutPost } from "../app/auth/signout/route";

describe("OAuth Login Route (/auth/login)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_SITE_URL;
  });

  it("returns redirect to Supabase OAuth and preserves Set-Cookie PKCE headers", async () => {
    mockSignInWithOAuth.mockResolvedValue({
      data: {
        url: "https://test.supabase.co/auth/v1/authorize?provider=google&code_challenge=xyz",
      },
      error: null,
    });

    const req = new Request("http://localhost:3000/auth/login?next=/cf/tourist");
    const res = await authLoginGet(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://test.supabase.co/auth/v1/authorize?provider=google&code_challenge=xyz"
    );

    // Verify PKCE code_verifier is explicitly bound in Set-Cookie
    const setCookie = res.headers.get("set-cookie");
    expect(setCookie).toContain("sb-mock-auth-token-code-verifier=verifier_12345");

    // Verify redirectTo argument passed to signInWithOAuth
    expect(mockSignInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo: "http://localhost:3000/auth/callback?next=%2Fcf%2Ftourist",
      },
    });
  });

  it("respects x-forwarded-host and x-forwarded-proto for canonical redirectTo on Vercel", async () => {
    process.env.VERCEL = "1";
    try {
      mockSignInWithOAuth.mockResolvedValue({
        data: { url: "https://test.supabase.co/auth/v1/authorize" },
        error: null,
      });

      const req = new Request("http://127.0.0.1:3000/auth/login?next=/sheets", {
        headers: {
          "x-forwarded-host": "cplore.vercel.app",
          "x-forwarded-proto": "https",
        },
      });

      const res = await authLoginGet(req);
      expect(res.status).toBe(307);

      expect(mockSignInWithOAuth).toHaveBeenCalledWith({
        provider: "google",
        options: {
          redirectTo: "https://cplore.vercel.app/auth/callback?next=%2Fsheets",
        },
      });
    } finally {
      delete process.env.VERCEL;
    }
  });

  it("ignores spoofed x-forwarded-host when not on Vercel", async () => {
    delete process.env.VERCEL;
    mockSignInWithOAuth.mockResolvedValue({
      data: { url: "https://test.supabase.co/auth/v1/authorize" },
      error: null,
    });

    const req = new Request("http://127.0.0.1:3000/auth/login?next=/sheets", {
      headers: {
        "x-forwarded-host": "evil.com",
        "x-forwarded-proto": "https",
      },
    });

    const res = await authLoginGet(req);
    expect(res.status).toBe(307);

    expect(mockSignInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo: "http://127.0.0.1:3000/auth/callback?next=%2Fsheets",
      },
    });
  });

  it("respects NEXT_PUBLIC_SITE_URL in production", async () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://cplore.dev";
    mockSignInWithOAuth.mockResolvedValue({
      data: { url: "https://test.supabase.co/auth/v1/authorize" },
      error: null,
    });

    const req = new Request("http://localhost:3000/auth/login?next=/settings");
    const res = await authLoginGet(req);
    expect(res.status).toBe(307);

    expect(mockSignInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo: "https://cplore.dev/auth/callback?next=%2Fsettings",
      },
    });
  });

  it("handles signInWithOAuth failure cleanly with redirect to /?error=auth_error", async () => {
    mockSignInWithOAuth.mockResolvedValue({
      data: null,
      error: new Error("Supabase auth unavailable"),
    });

    const req = new Request("http://localhost:3000/auth/login");
    const res = await authLoginGet(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/?error=auth_error");
  });
});

describe("OAuth Callback Route (/auth/callback)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_SITE_URL;
  });

  it("handles OAuth provider error cleanly (e.g. access_denied)", async () => {
    const req = new Request(
      "http://localhost:3000/auth/callback?error=access_denied&error_description=User+cancelled"
    );
    const res = await authCallbackGet(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/?error=access_denied");
  });

  it("redirects with missing_code when neither code nor error is present", async () => {
    const req = new Request("http://localhost:3000/auth/callback?next=/cf/maspy");
    const res = await authCallbackGet(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/?error=missing_code");
  });

  it("exchanges code for session and binds Set-Cookie session headers on redirect", async () => {
    mockExchangeCodeForSession.mockResolvedValue({ error: null });

    const req = new Request(
      "http://localhost:3000/auth/callback?code=valid_test_code&next=/cf/tourist"
    );
    const res = await authCallbackGet(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/cf/tourist");

    // Session cookie bound to response
    const setCookie = res.headers.get("set-cookie");
    expect(setCookie).toContain("sb-mock-auth-token=session_token_abc");
    expect(mockExchangeCodeForSession).toHaveBeenCalledWith("valid_test_code");
  });

  it("handles exchange failure by redirecting to /?error=auth_exchange_failed", async () => {
    mockExchangeCodeForSession.mockResolvedValue({
      error: new Error("Invalid or expired code verifier"),
    });

    const req = new Request(
      "http://localhost:3000/auth/callback?code=bad_code&next=/cf/tourist"
    );
    const res = await authCallbackGet(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/?error=auth_exchange_failed"
    );
  });

  it("neutralizes open-redirect attempts in next parameter", async () => {
    mockExchangeCodeForSession.mockResolvedValue({ error: null });

    const req = new Request(
      "http://localhost:3000/auth/callback?code=test_code&next=https://evil.com/steal"
    );
    const res = await authCallbackGet(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/");
  });

  it("neutralizes protocol-relative // redirects", async () => {
    mockExchangeCodeForSession.mockResolvedValue({ error: null });

    const req = new Request(
      "http://localhost:3000/auth/callback?code=test_code&next=//evil.com"
    );
    const res = await authCallbackGet(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/");
  });
});

describe("Signout Route (/auth/signout)", () => {
  it("rejects request without origin header with 403", async () => {
    const req = new Request("http://localhost:3000/auth/signout", {
      method: "POST",
    });
    const res = await authSignoutPost(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe("Invalid origin");
  });

  it("rejects cross-site Sec-Fetch-Site requests with 403", async () => {
    const req = new Request("http://localhost:3000/auth/signout", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "sec-fetch-site": "cross-site",
      },
    });
    const res = await authSignoutPost(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe("Invalid origin");
  });

  it("rejects cross-origin requests with 403", async () => {
    const req = new Request("http://localhost:3000/auth/signout", {
      method: "POST",
      headers: {
        origin: "https://evil-attacker.com",
      },
    });
    const res = await authSignoutPost(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe("Invalid origin");
  });

  it("allows same-origin signout and redirects to / with 303", async () => {
    const req = new Request("http://localhost:3000/auth/signout", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
      },
    });
    const res = await authSignoutPost(req);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("http://localhost:3000/");
  });
});

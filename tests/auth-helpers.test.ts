import { describe, it, expect, afterEach } from "vitest";
import {
  sanitizeNextRedirect,
  isRecentSignIn,
  isSameOrigin,
  verifyCsrfOrigin,
  getCanonicalOrigin,
  getSafeAuthErrorMessage,
} from "../lib/auth/helpers";

describe("sanitizeNextRedirect (Open-Redirect Prevention)", () => {
  it("defaults to / for missing, null, empty or whitespace input", () => {
    expect(sanitizeNextRedirect(null)).toBe("/");
    expect(sanitizeNextRedirect(undefined)).toBe("/");
    expect(sanitizeNextRedirect("")).toBe("/");
    expect(sanitizeNextRedirect("   ")).toBe("/");
  });

  it("permits safe relative application paths", () => {
    expect(sanitizeNextRedirect("/cf/0004arpit")).toBe("/cf/0004arpit");
    expect(sanitizeNextRedirect("/settings")).toBe("/settings");
    expect(sanitizeNextRedirect("/contests")).toBe("/contests");
    expect(sanitizeNextRedirect("/cf/maspy?tab=problems")).toBe(
      "/cf/maspy?tab=problems"
    );
  });

  it("rejects absolute URLs with protocol", () => {
    expect(sanitizeNextRedirect("http://evil.com")).toBe("/");
    expect(sanitizeNextRedirect("https://evil.com/leak")).toBe("/");
    expect(sanitizeNextRedirect("javascript:alert(1)")).toBe("/");
    expect(sanitizeNextRedirect("data:text/html,evil")).toBe("/");
  });

  it("rejects protocol-relative and scheme tricks", () => {
    expect(sanitizeNextRedirect("//evil.com")).toBe("/");
    expect(sanitizeNextRedirect("//evil.com/path")).toBe("/");
    expect(sanitizeNextRedirect("/\\evil.com")).toBe("/");
    expect(sanitizeNextRedirect("/http://evil.com")).toBe("/");
    expect(sanitizeNextRedirect("/https://evil.com")).toBe("/");
  });

  it("rejects backslashes anywhere in path", () => {
    expect(sanitizeNextRedirect("/cf/tourist\\evil")).toBe("/");
    expect(sanitizeNextRedirect("/settings\\")).toBe("/");
  });

  it("rejects colons anywhere in path to prevent protocol confusion", () => {
    expect(sanitizeNextRedirect("/http:evil.com")).toBe("/");
    expect(sanitizeNextRedirect("/path:extra")).toBe("/");
  });

  it("rejects strings containing control characters or whitespace", () => {
    expect(sanitizeNextRedirect("/settings\n")).toBe("/");
    expect(sanitizeNextRedirect("/settings\r")).toBe("/");
    expect(sanitizeNextRedirect("/settings evil")).toBe("/");
  });
});

describe("isRecentSignIn (10-minute Staleness Safeguard)", () => {
  const now = 1700000000000; // Reference timestamp

  it("returns true when signed in within 10 minutes", () => {
    const fiveMinutesAgo = new Date(now - 5 * 60 * 1000).toISOString();
    expect(isRecentSignIn(fiveMinutesAgo, now)).toBe(true);
  });

  it("returns true at exactly 10 minutes boundary (600,000 ms)", () => {
    const tenMinutesAgo = new Date(now - 10 * 60 * 1000).toISOString();
    expect(isRecentSignIn(tenMinutesAgo, now)).toBe(true);
  });

  it("returns false when session is older than 10 minutes", () => {
    const tenMinutesAndOneSecondAgo = new Date(
      now - (10 * 60 * 1000 + 1000)
    ).toISOString();
    expect(isRecentSignIn(tenMinutesAndOneSecondAgo, now)).toBe(false);

    const oneHourAgo = new Date(now - 60 * 60 * 1000).toISOString();
    expect(isRecentSignIn(oneHourAgo, now)).toBe(false);
  });

  it("handles clock skew up to 5s gracefully", () => {
    const twoSecondsInFuture = new Date(now + 2000).toISOString();
    expect(isRecentSignIn(twoSecondsInFuture, now)).toBe(true);
  });

  it("rejects timestamps more than 5s in future", () => {
    const tenSecondsInFuture = new Date(now + 10000).toISOString();
    expect(isRecentSignIn(tenSecondsInFuture, now)).toBe(false);
  });

  it("returns false for invalid, empty or null inputs", () => {
    expect(isRecentSignIn(null, now)).toBe(false);
    expect(isRecentSignIn(undefined, now)).toBe(false);
    expect(isRecentSignIn("not-a-date", now)).toBe(false);
    expect(isRecentSignIn("", now)).toBe(false);
  });
});

describe("isSameOrigin (CSRF Origin Validation)", () => {
  const expected = "https://cplore.vercel.app";

  it("returns true for matching origin", () => {
    expect(isSameOrigin("https://cplore.vercel.app", expected)).toBe(true);
    expect(
      isSameOrigin("http://localhost:3000", "http://localhost:3000")
    ).toBe(true);
  });

  it("returns false for mismatched origin", () => {
    expect(isSameOrigin("https://attacker.com", expected)).toBe(false);
    expect(isSameOrigin("http://cplore.vercel.app", expected)).toBe(false); // http vs https
    expect(isSameOrigin("https://evil.cplore.vercel.app", expected)).toBe(false);
  });

  it("returns false for null, undefined, or malformed origin", () => {
    expect(isSameOrigin(null, expected)).toBe(false);
    expect(isSameOrigin(undefined, expected)).toBe(false);
    expect(isSameOrigin("malformed-url", expected)).toBe(false);
  });
});

describe("verifyCsrfOrigin (Fail-Closed CSRF Validation)", () => {
  it("rejects request when Sec-Fetch-Site is cross-site even with matching origin", async () => {
    const req = new Request("http://localhost:3000/api/handle/unlink", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "sec-fetch-site": "cross-site",
      },
    });
    const res = verifyCsrfOrigin(req);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(403);
    const body = await res?.json();
    expect(body.error).toBe("Invalid origin");
  });

  it("rejects request when Origin header is missing", async () => {
    const req = new Request("http://localhost:3000/api/handle/unlink", {
      method: "POST",
    });
    const res = verifyCsrfOrigin(req);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(403);
    const body = await res?.json();
    expect(body.error).toBe("Invalid origin");
  });

  it("rejects request when Origin header is empty", async () => {
    const req = new Request("http://localhost:3000/api/handle/unlink", {
      method: "POST",
      headers: {
        origin: "",
      },
    });
    const res = verifyCsrfOrigin(req);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(403);
    const body = await res?.json();
    expect(body.error).toBe("Invalid origin");
  });

  it("rejects request when Origin header does not match request url origin", async () => {
    const req = new Request("http://localhost:3000/api/handle/unlink", {
      method: "POST",
      headers: {
        origin: "https://evil.com",
      },
    });
    const res = verifyCsrfOrigin(req);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(403);
    const body = await res?.json();
    expect(body.error).toBe("Invalid origin");
  });

  it("allows request when Origin matches request url origin", () => {
    const req = new Request("http://localhost:3000/api/handle/unlink", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        "sec-fetch-site": "same-origin",
      },
    });
    const res = verifyCsrfOrigin(req);
    expect(res).toBeNull();
  });

  it("allows request when Origin matches NEXT_PUBLIC_SITE_URL fallback behind proxies", () => {
    const originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
    try {
      process.env.NEXT_PUBLIC_SITE_URL = "https://cplore.vercel.app";
      // Request arrived at internal loopback address behind proxy
      const req = new Request("http://127.0.0.1:3000/api/handle/unlink", {
        method: "POST",
        headers: {
          origin: "https://cplore.vercel.app",
        },
      });
      const res = verifyCsrfOrigin(req);
      expect(res).toBeNull();
    } finally {
      process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
    }
  });
});

describe("getCanonicalOrigin (Host Poisoning Prevention)", () => {
  const originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const originalVercel = process.env.VERCEL;

  afterEach(() => {
    if (originalSiteUrl !== undefined) {
      process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
    } else {
      delete process.env.NEXT_PUBLIC_SITE_URL;
    }
    if (originalVercel !== undefined) {
      process.env.VERCEL = originalVercel;
    } else {
      delete process.env.VERCEL;
    }
  });

  it("prioritizes NEXT_PUBLIC_SITE_URL origin when validly set", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://cplore.com/subpath";
    const req = new Request("http://localhost:3000/auth/login", {
      headers: {
        "x-forwarded-host": "evil.com",
      },
    });
    expect(getCanonicalOrigin(req)).toBe("https://cplore.com");
  });

  it("ignores X-Forwarded-Host when VERCEL is not set (prevents host header poisoning)", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.VERCEL;

    const req = new Request("http://localhost:3000/auth/login", {
      headers: {
        "x-forwarded-host": "evil.com",
        "x-forwarded-proto": "https",
      },
    });
    // Outside Vercel, must fall back strictly to request.url origin
    expect(getCanonicalOrigin(req)).toBe("http://localhost:3000");
  });

  it("respects X-Forwarded-Host when VERCEL is set", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    process.env.VERCEL = "1";

    const req = new Request("http://localhost:3000/auth/login", {
      headers: {
        "x-forwarded-host": "cplore.vercel.app",
        "x-forwarded-proto": "https",
      },
    });
    expect(getCanonicalOrigin(req)).toBe("https://cplore.vercel.app");
  });

  it("takes the first host in comma-separated X-Forwarded-Host when on Vercel", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    process.env.VERCEL = "1";

    const req = new Request("http://localhost:3000/auth/login", {
      headers: {
        "x-forwarded-host": "cplore.vercel.app, proxy.internal",
        "x-forwarded-proto": "https",
      },
    });
    expect(getCanonicalOrigin(req)).toBe("https://cplore.vercel.app");
  });

  it("rejects malicious characters in X-Forwarded-Host even on Vercel", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    process.env.VERCEL = "1";

    const req = new Request("http://localhost:3000/auth/login", {
      headers: {
        "x-forwarded-host": "evil.com/exploit",
        "x-forwarded-proto": "https",
      },
    });
    expect(getCanonicalOrigin(req)).toBe("http://localhost:3000");
  });
});

describe("getSafeAuthErrorMessage (Reflected Phishing Prevention)", () => {
  it("returns null for null, undefined, empty, or whitespace-only code", () => {
    expect(getSafeAuthErrorMessage(null)).toBeNull();
    expect(getSafeAuthErrorMessage(undefined)).toBeNull();
    expect(getSafeAuthErrorMessage("")).toBeNull();
    expect(getSafeAuthErrorMessage("   ")).toBeNull();
  });

  it("returns friendly static message for allowlisted error codes", () => {
    expect(getSafeAuthErrorMessage("access_denied")).toBe(
      "Google sign-in was cancelled or access was denied. If testing, please ensure your email is added to the Google OAuth consent test users."
    );
    expect(getSafeAuthErrorMessage("auth_exchange_failed")).toBe(
      "Could not complete sign-in. Your session code may have expired. Please try again."
    );
    expect(getSafeAuthErrorMessage("missing_code")).toBe(
      "Sign-in could not be completed because no authorization code was received."
    );
    expect(getSafeAuthErrorMessage("auth_error")).toBe(
      "Authentication service error. Please try again shortly."
    );
    expect(getSafeAuthErrorMessage("auth_callback_error")).toBe(
      "An unexpected error occurred during sign-in. Please try again."
    );
    expect(getSafeAuthErrorMessage("auth_required")).toBe(
      "Please sign in to access this feature."
    );
  });

  it("returns generic fallback without reflecting injected string for arbitrary or malicious inputs", () => {
    const maliciousInput = "CRITICAL+SECURITY+ALERT:+Call+Support+at+evil.com";
    const msg = getSafeAuthErrorMessage(maliciousInput);
    expect(msg).toBe("Authentication error occurred. Please try again.");
    expect(msg).not.toContain("evil.com");
    expect(msg).not.toContain("CRITICAL");

    expect(getSafeAuthErrorMessage("javascript:alert(1)")).toBe(
      "Authentication error occurred. Please try again."
    );
    expect(getSafeAuthErrorMessage("<script>alert(1)</script>")).toBe(
      "Authentication error occurred. Please try again."
    );
    expect(getSafeAuthErrorMessage("random_nonexistent_code")).toBe(
      "Authentication error occurred. Please try again."
    );
  });
});

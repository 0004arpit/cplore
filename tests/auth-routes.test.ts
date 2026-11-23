import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: {
      signOut: vi.fn().mockResolvedValue({ error: null }),
      exchangeCodeForSession: vi.fn().mockResolvedValue({ error: null }),
    },
  }),
}));

import { GET as authCallbackGet } from "../app/auth/callback/route";
import { POST as authSignoutPost } from "../app/auth/signout/route";

describe("OAuth Callback Route (/auth/callback)", () => {
  it("redirects safely to clean next path when no code provided", async () => {
    const req = new Request("http://localhost:3000/auth/callback?next=/cf/maspy");
    const res = await authCallbackGet(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/cf/maspy");
  });

  it("neutralizes open-redirect attempts in next parameter", async () => {
    const req = new Request(
      "http://localhost:3000/auth/callback?next=https://evil.com/steal"
    );
    const res = await authCallbackGet(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/");
  });

  it("neutralizes protocol-relative // redirects", async () => {
    const req = new Request("http://localhost:3000/auth/callback?next=//evil.com");
    const res = await authCallbackGet(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/");
  });
});

describe("Signout Route (/auth/signout)", () => {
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

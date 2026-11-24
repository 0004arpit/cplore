import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export interface CookieRecord {
  name: string;
  value: string;
  options?: any;
}

export async function createClient(onCookieSet?: (cookie: CookieRecord) => void) {
  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Missing Supabase credentials (NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY)"
    );
  }

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(
        cookiesToSet: Array<{
          name: string;
          value: string;
          options?: Record<string, unknown>;
        }>
      ) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
            if (onCookieSet) {
              onCookieSet({ name, value, options });
            }
          });
        } catch {
          // Called from a Server Component where cookies cannot be mutated
        }
      },
    },
  });
}


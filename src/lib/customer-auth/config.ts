/**
 * Customer membership switches — Aşama 5 (SUPABASE_PLAN.md §8.2, D22–D26).
 * Server-only.
 *
 * Like the production order-intake gate, these are decided in code, never by
 * an environment variable or a request field: opening any of them is a code
 * change, a deploy and a separate approval.
 */

import { expectedDataEnvironment } from "../supabase-server";
import type { MembershipTermsView, SocialAuthProvider } from "../auth";

if (typeof window !== "undefined") {
  throw new Error("customer-auth/config.ts must never be imported on the client");
}

export const SOCIAL_PROVIDERS: SocialAuthProvider[] = ["google", "apple", "facebook"];

/**
 * Social providers the code allows (D22). A button shows only when the
 * provider is allowed here AND enabled in the connected Supabase project
 * (Authentication › Providers), so nothing is offered before it is set up.
 *
 * google, facebook — allowed. The automatic linking risk (A25: Supabase
 * links an OAuth sign-in to an existing account with the same e-mail, and
 * with "Confirm email" off a password account's address isn't proven) is
 * handled in finishSocialSignIn: a social identity attached to an account
 * that was first opened with a password is refused and its session dropped;
 * that account signs in with its password (or resets it by e-mail).
 *
 * apple — later (D22).
 */
export const SOCIAL_PROVIDERS_ALLOWED: Record<SocialAuthProvider, boolean> = {
  google: true,
  apple: false,
  facebook: true,
};

/** `version` is stored with each consent (customer_profiles.terms_version). */
export type MembershipTerms = MembershipTermsView;

/**
 * The published membership texts (D26, A24) — none yet. While this is null
 * no consent is asked for and none is stored: the profile's consent columns
 * stay empty, nothing is recorded "as if" accepted.
 */
export function membershipTerms(): MembershipTerms | null {
  return null;
}

/**
 * New accounts may be created only with test data (local development and
 * Vercel Preview, project marked "test") so the web team can try the sign-up
 * flow. Production stays closed: opening membership to real customers needs
 * the published texts and a separate approval (D26).
 */
export function isSignupOpen(): boolean {
  return expectedDataEnvironment() === "test";
}

export type CustomerAuthConfig = { url: string; anonKey: string };

/**
 * Supabase Auth needs the project URL, the anon (publishable) key — server-only
 * here, never sent to the browser — and the service role for the member's
 * rows. Null when any is missing (e.g. no `.env.local`): membership is then
 * unavailable, guest checkout keeps working.
 */
export function customerAuthConfig(): CustomerAuthConfig | null {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  return { url: url.replace(/\/+$/, ""), anonKey };
}

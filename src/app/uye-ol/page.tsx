import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { RegisterForm, type RegisterStatus } from "@/components/auth/RegisterForm";
import { safeNextPath } from "@/lib/auth";
import { isSignupOpen, membershipTerms } from "@/lib/customer-auth/config";
import { getMemberState, membershipAvailable } from "@/lib/customer-auth/next";
import { availableSocialProviders, SOCIAL_PREVIEW_PROVIDERS, socialPreviewRequested } from "@/lib/customer-auth/providers";

export const metadata: Metadata = {
  title: "Üye Ol",
  robots: { index: false, follow: true },
};

export default async function UyeOlPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const next = safeNextPath(params.next);

  const state = await getMemberState();
  if (state.kind === "member") redirect(next);
  if (state.kind === "needs_profile") redirect(`/uyelik-tamamla?next=${encodeURIComponent(next)}`);

  // test data only (local + Preview); Production waits for the texts + approval (D26)
  const open = isSignupOpen();
  const available = open && (await membershipAvailable());
  const status: RegisterStatus = !open ? "closed" : available ? "open" : "unavailable";
  const live = status === "open" ? await availableSocialProviders() : [];
  // local design check only: inactive buttons when no provider is set up yet
  const socialPreview = live.length === 0 && socialPreviewRequested(params["sosyal-onizleme"]);
  const providers = socialPreview ? SOCIAL_PREVIEW_PROVIDERS : live;

  return (
    <AuthShell
      title="Funda Hesabınızı Oluşturun"
      subtitle="Birkaç adımda hesabınızı oluşturun."
      altPrompt={
        <>
          Zaten hesabınız var mı?{" "}
          <Link href="/giris" className="font-semibold text-burgundy hover:text-chocolate-light">
            Giriş Yap →
          </Link>
        </>
      }
    >
      <RegisterForm status={status} terms={membershipTerms()} providers={providers} socialPreview={socialPreview} next={next} />
    </AuthShell>
  );
}

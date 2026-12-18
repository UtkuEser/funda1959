import type { Metadata } from "next";
import { AccountShell } from "@/components/account/AccountShell";
import { AccountUnavailable } from "@/components/account/AccountUnavailable";
import { ContactPreferences } from "@/components/legal/ContactPreferences";
import { requireMemberPage } from "@/lib/customer-auth/next";

export const metadata: Metadata = {
  title: "İletişim Tercihlerim",
  robots: { index: false, follow: false },
};

export default async function IletisimTercihleriPage() {
  const member = await requireMemberPage("/hesabim/iletisim-tercihleri");
  if (member.kind !== "member") return <AccountUnavailable current="contact-preferences" title="İletişim Tercihlerim" />;

  return (
    <AccountShell
      current="contact-preferences"
      title="İletişim Tercihlerim"
      subtitle="Kampanya izinlerinizi ve çerez tercihlerinizi yönetin."
    >
      <ContactPreferences />
    </AccountShell>
  );
}

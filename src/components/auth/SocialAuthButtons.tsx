import { socialSignInHref, type SocialAuthProvider } from "@/lib/auth";
import { AppleIcon, FacebookIcon, GoogleIcon } from "./provider-icons";

const PROVIDERS: Record<
  SocialAuthProvider,
  { label: string; Icon: (props: React.SVGProps<SVGSVGElement>) => React.ReactElement }
> = {
  google: { label: "Google", Icon: GoogleIcon },
  apple: { label: "Apple", Icon: AppleIcon },
  facebook: { label: "Facebook", Icon: FacebookIcon },
};

/** Google first, then Facebook, then Apple — the order customers expect */
const ORDER: SocialAuthProvider[] = ["google", "facebook", "apple"];

const BUTTON =
  "flex h-12 w-full items-center justify-center gap-3 rounded-md border border-sand bg-white px-4 font-sans text-[14.5px] font-medium text-espresso transition-colors";

/**
 * "Google ile devam et" / "Facebook ile devam et" for /giris and /uye-ol —
 * stacked, equal size, light with a thin border, the providers' own marks.
 * Only the providers the server says are available (allowed in code AND
 * enabled in Supabase, D22) are rendered as links; nothing otherwise.
 * `preview` (local design check only, see /giris) draws them inactive.
 */
export function SocialAuthButtons({
  providers,
  next,
  preview = false,
}: {
  providers: SocialAuthProvider[];
  next?: string;
  preview?: boolean;
}) {
  if (providers.length === 0) return null;
  const list = ORDER.filter((p) => providers.includes(p));
  return (
    <div className="space-y-2.5">
      {list.map((id) => {
        const { label, Icon } = PROVIDERS[id];
        const content = (
          <>
            <Icon className="h-5 w-5 shrink-0" aria-hidden />
            <span>{label} ile devam et</span>
          </>
        );
        return preview ? (
          <span key={id} aria-disabled="true" className={`${BUTTON} cursor-not-allowed opacity-70`}>
            {content}
          </span>
        ) : (
          <a
            key={id}
            href={socialSignInHref(id, next)}
            className={`${BUTTON} hover:border-taupe hover:bg-cream-light focus-visible:border-burgundy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-burgundy/35`}
          >
            {content}
          </a>
        );
      })}
      {preview && (
        <p className="font-sans text-[12px] leading-relaxed text-taupe">
          Tasarım önizlemesi (yalnızca yerel): sağlayıcı kurulumu tamamlanmadığı için butonlar çalışmaz ve müşteriye gösterilmez.
        </p>
      )}
    </div>
  );
}

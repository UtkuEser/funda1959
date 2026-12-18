import { LEGAL_DOCS, legalDoc, type LegalDocSlug } from "@/lib/legal/documents";
import { readLegalDoc } from "@/lib/legal/text.server";

// the texts are files in the project: read at build time, served as static responses
export const dynamicParams = false;

export function generateStaticParams() {
  return LEGAL_DOCS.map((d) => ({ slug: d.slug }));
}

/** A legal text for the reading window (LegalDocumentDialog). */
export async function GET(_request: Request, { params }: RouteContext<"/api/legal/[slug]">) {
  const { slug } = await params;
  if (!legalDoc(slug)) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json(await readLegalDoc(slug as LegalDocSlug));
}

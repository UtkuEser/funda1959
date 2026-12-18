/**
 * One JSON-LD block. "<" is written as < so text inside the data can
 * never close the script tag (Next.js JSON-LD guide).
 */
export function JsonLd({ data }: { data: object | object[] }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}

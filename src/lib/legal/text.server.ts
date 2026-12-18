import { readFile } from "node:fs/promises";
import path from "node:path";
import { legalDoc, type LegalBlock, type LegalDocSlug, type LegalDocView } from "./documents";

/**
 * Reads a legal text from content/legal/<slug>.md. The format is plain text
 * with a few marks (see content/legal/README.md):
 *
 *   ---                       optional header lines
 *   surum: 1.0
 *   yururluk: 01.01.2027
 *   ---
 *   ## Heading / ### Sub-heading
 *   Paragraphs separated by an empty line; **bold**
 *   - list item / 1. numbered item
 *
 * HTML comments (the file's "paste the text below" note) are ignored, so a
 * file with only its note is an empty document: not ready.
 */
const DIR = path.join(process.cwd(), "content", "legal");

export async function readLegalDoc(slug: LegalDocSlug): Promise<LegalDocView> {
  const doc = legalDoc(slug);
  if (!doc) throw new Error(`unknown legal document: ${slug}`);
  const raw = await readFile(path.join(DIR, `${slug}.md`), "utf8").catch(() => "");
  const { meta, body } = splitHeader(raw.replace(/<!--[\s\S]*?-->/g, ""));
  const blocks = parseBlocks(body);
  return {
    slug,
    title: doc.title,
    ready: blocks.length > 0,
    blocks,
    version: meta.surum ?? null,
    effectiveDate: meta.yururluk ?? null,
  };
}

function splitHeader(text: string): { meta: Record<string, string>; body: string } {
  const m = /^\s*---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^\s*([a-zçğıöşü]+)\s*:\s*(.+?)\s*$/i.exec(line);
    if (kv && kv[2]) meta[kv[1].toLocaleLowerCase("tr")] = kv[2];
  }
  return { meta, body: text.slice(m[0].length) };
}

function parseBlocks(body: string): LegalBlock[] {
  const blocks: LegalBlock[] = [];
  let para: string[] = [];
  let list: { t: "ul" | "ol"; items: string[] } | null = null;
  const flush = () => {
    if (para.length) blocks.push({ t: "p", text: para.join(" ") });
    if (list) blocks.push(list);
    para = [];
    list = null;
  };
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      flush();
      continue;
    }
    const heading = /^(#{2,3})\s+(.+)$/.exec(line) ?? /^#\s+(.+)$/.exec(line);
    if (heading) {
      flush();
      const level = heading.length === 3 && heading[1] === "###" ? "h3" : "h2";
      blocks.push({ t: level, text: heading[heading.length - 1] });
      continue;
    }
    const bullet = /^[-•*]\s+(.+)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.+)$/.exec(line);
    const item = bullet ?? numbered;
    if (item) {
      const t = bullet ? "ul" : "ol";
      if (para.length) {
        blocks.push({ t: "p", text: para.join(" ") });
        para = [];
      }
      if (!list || list.t !== t) {
        if (list) blocks.push(list);
        list = { t, items: [] };
      }
      list.items.push(item[1]);
      continue;
    }
    if (list) {
      blocks.push(list);
      list = null;
    }
    para.push(line);
  }
  flush();
  return blocks;
}

/**
 * Parsers for permitted structured sources. Only metadata is kept: title,
 * link, date and a short plain-text excerpt (≤ 400 chars) for reviewer context.
 */
export interface FeedItem {
  externalId: string;
  title: string;
  url: string;
  publishedAt: Date | null;
  excerpt: string;
}

const EXCERPT = 400;

export function plainText(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[`*_#>]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const clip = (s: string) => (s.length > EXCERPT ? s.slice(0, EXCERPT - 1).trimEnd() + "…" : s);

export function parseGithubReleases(json: unknown): FeedItem[] {
  if (!Array.isArray(json)) return [];
  return json
    .filter((r) => r && typeof r === "object" && !(r as { draft?: boolean }).draft)
    .map((r) => {
      const x = r as { id: number; name?: string; tag_name?: string; html_url?: string; published_at?: string; body?: string; prerelease?: boolean };
      return {
        externalId: String(x.id),
        title: `${x.name || x.tag_name || "release"}${x.prerelease ? " (pre-release)" : ""}`,
        url: x.html_url ?? "",
        publishedAt: x.published_at ? new Date(x.published_at) : null,
        excerpt: clip(plainText(x.body ?? "")),
      };
    })
    .filter((i) => i.url.startsWith("https://"));
}

function tag(block: string, name: string): string {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m ? m[1].trim() : "";
}

/** RSS 2.0 <item> and Atom <entry>. */
export function parseFeed(xml: string): FeedItem[] {
  const items: FeedItem[] = [];
  const blocks = [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi), ...xml.matchAll(/<entry[\s>][\s\S]*?<\/entry>/gi)].map((m) => m[0]);
  for (const b of blocks) {
    const title = plainText(tag(b, "title"));
    let url = plainText(tag(b, "link"));
    if (!url) url = b.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? "";
    const guid = plainText(tag(b, "guid")) || plainText(tag(b, "id")) || url;
    const date = tag(b, "pubDate") || tag(b, "published") || tag(b, "updated");
    const desc = tag(b, "description") || tag(b, "summary") || tag(b, "content");
    if (!title || !url.startsWith("https://")) continue;
    const d = date ? new Date(plainText(date)) : null;
    items.push({ externalId: guid.slice(0, 500), title, url, publishedAt: d && !isNaN(d.getTime()) ? d : null, excerpt: clip(plainText(desc)) });
  }
  return items;
}

import { describe, expect, it } from "vitest";
import { parseFeed, parseGithubReleases, plainText } from "../src/research/parse";

describe("parseGithubReleases", () => {
  it("keeps metadata only and skips drafts", () => {
    const items = parseGithubReleases([
      { id: 1, name: "v27.4.0", html_url: "https://github.com/moby/moby/releases/tag/v27.4.0", published_at: "2026-11-30T10:00:00Z", body: "## Bug fixes\n* **Fix** something `important`" },
      { id: 2, name: "draft", draft: true, html_url: "https://github.com/x" },
      { id: 3, tag_name: "v28.0.0-rc.1", prerelease: true, html_url: "https://github.com/moby/moby/releases/tag/v28.0.0-rc.1" },
    ]);
    expect(items).toHaveLength(2);
    expect(items[0].excerpt).toBe("Bug fixes Fix something important");
    expect(items[1].title).toBe("v28.0.0-rc.1 (pre-release)");
  });
  it("clips long bodies to a short excerpt", () => {
    const [i] = parseGithubReleases([{ id: 9, name: "x", html_url: "https://github.com/a", body: "word ".repeat(500) }]);
    expect(i.excerpt.length).toBeLessThanOrEqual(400);
  });
  it("tolerates unexpected payloads", () => expect(parseGithubReleases({ message: "rate limited" })).toEqual([]));
});

describe("parseFeed", () => {
  it("parses RSS 2.0", () => {
    const xml = `<rss><channel><item><title><![CDATA[Docker Desktop 5.0 &amp; more]]></title><link>https://www.docker.com/blog/x/</link><guid>abc</guid><pubDate>Mon, 01 Dec 2026 10:00:00 +0000</pubDate><description>&lt;p&gt;Hello &lt;b&gt;world&lt;/b&gt;&lt;/p&gt;</description></item></channel></rss>`;
    const [i] = parseFeed(xml);
    expect(i.title).toBe("Docker Desktop 5.0 & more");
    expect(i.url).toBe("https://www.docker.com/blog/x/");
    expect(i.externalId).toBe("abc");
    expect(i.publishedAt?.toISOString()).toBe("2026-12-01T10:00:00.000Z");
  });
  it("parses Atom entries with href links", () => {
    const xml = `<feed><entry><title>K8s v1.36</title><link href="https://kubernetes.io/blog/2026/12/01/v1-36/"/><id>tag:k8s,1</id><updated>2026-12-01T00:00:00Z</updated><summary>Release</summary></entry></feed>`;
    const [i] = parseFeed(xml);
    expect(i.url).toBe("https://kubernetes.io/blog/2026/12/01/v1-36/");
    expect(i.externalId).toBe("tag:k8s,1");
  });
  it("drops non-https links", () => expect(parseFeed("<item><title>x</title><link>http://insecure</link></item>")).toEqual([]));
});

describe("plainText", () => {
  it("strips tags, entities and markdown markers", () => expect(plainText("<p>**Hi** &amp; `bye`</p>")).toBe("Hi & bye"));
});

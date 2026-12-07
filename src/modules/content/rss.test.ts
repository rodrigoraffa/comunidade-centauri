import { describe, expect, it } from "vitest";
import { htmlToText, parseDuration, parseFeed, truncate } from "./rss";

const blog = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel><title><![CDATA[Clube Centauri]]></title>
<item>
  <title><![CDATA[Eclipse lunar: como observar]]></title>
  <description><![CDATA[<p>Veja dicas &amp; horários <b>para</b> o eclipse.</p><script>alert(1)</script>]]></description>
  <link>https://www.clubecentauri.com.br/post/eclipse-lunar</link>
  <guid isPermaLink="false">abc123</guid>
  <pubDate>Fri, 04 Dec 2026 12:00:00 GMT</pubDate>
  <enclosure url="https://static.wixstatic.com/media/capa.jpg" length="0" type="image/jpeg"/>
</item>
<item>
  <title>Sem data</title>
  <link>https://www.clubecentauri.com.br/post/x</link>
</item>
<item>
  <title>Link inseguro</title>
  <link>http://exemplo.com/post</link>
  <pubDate>Fri, 04 Dec 2026 12:00:00 GMT</pubDate>
</item>
</channel></rss>`;

const podcast = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
<channel>
  <title>CentauriCast</title>
  <itunes:image href="https://d3t3ozftmdmh3i.cloudfront.net/capa-canal.jpg"/>
  <item>
    <title><![CDATA[Ep. 12 - Buracos negros]]></title>
    <description><![CDATA[<p>Conversa sobre buracos negros.</p>]]></description>
    <link>https://podcasters.spotify.com/pod/show/centauricast/episodes/ep12</link>
    <guid isPermaLink="false">e2a4-guid</guid>
    <pubDate>Mon, 30 Nov 2026 10:00:00 GMT</pubDate>
    <enclosure url="https://anchor.fm/s/f84e6800/podcast/play/123/audio.m4a" length="1000" type="audio/x-m4a"/>
    <itunes:duration>01:05:30</itunes:duration>
  </item>
  <item>
    <title>Ep. 12 - Buracos negros</title>
    <link>https://podcasters.spotify.com/pod/show/centauricast/episodes/ep12b</link>
    <guid>outro-guid</guid>
    <pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate>
    <enclosure url="https://anchor.fm/s/f84e6800/podcast/play/124/audio.m4a" type="audio/mpeg"/>
    <itunes:duration>2730</itunes:duration>
  </item>
</channel></rss>`;

describe("feeds RSS", () => {
  it("blog: título, resumo em texto, capa, link https; ignora itens sem data ou link http", () => {
    const items = parseFeed(blog);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      guid: "abc123",
      title: "Eclipse lunar: como observar",
      summary: "Veja dicas & horários para o eclipse.",
      imageUrl: "https://static.wixstatic.com/media/capa.jpg",
      audioUrl: null,
    });
    expect(items[0]!.summary).not.toContain("alert");
  });

  it("podcast: áudio, duração, capa do canal; títulos repetidos não se confundem (guid)", () => {
    const items = parseFeed(podcast);
    expect(items.map((i) => i.guid)).toEqual(["e2a4-guid", "outro-guid"]);
    expect(items[0]).toMatchObject({
      audioUrl: "https://anchor.fm/s/f84e6800/podcast/play/123/audio.m4a",
      durationSeconds: 3930,
      imageUrl: "https://d3t3ozftmdmh3i.cloudfront.net/capa-canal.jpg",
    });
    expect(items[1]!.durationSeconds).toBe(2730);
  });

  it("recusa XML que não é RSS", () => {
    expect(() => parseFeed("<html></html>")).toThrow(/inválido/);
    expect(() => parseFeed('<!DOCTYPE x [<!ENTITY a "aaaa">]><rss><channel></channel></rss>')).toThrow(/DTD/);
  });

  it("utilidades", () => {
    expect(htmlToText("a&#39;b &#x41; <br/>c")).toBe("a'b A\nc");
    expect(parseDuration("45:10")).toBe(2710);
    expect(parseDuration("abc")).toBeNull();
    expect(truncate("palavra ".repeat(200), 50).length).toBeLessThanOrEqual(50);
  });
});

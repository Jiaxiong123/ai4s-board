import assert from "node:assert/strict";
import test from "node:test";
import { abstractFromIndex, pmcidOf, readmeImage, readmeText } from "../hot-media.ts";

test("OpenAlex 的倒排摘要拼回原文", () => {
  assert.equal(abstractFromIndex({ Proteins: [0], are: [1], essential: [2], "proteins.": [4], to: [3] }), "Proteins are essential to proteins.");
  assert.equal(abstractFromIndex(null), "");
});

test("PMC 号从各种写法里取出来", () => {
  assert.equal(pmcidOf("https://www.ncbi.nlm.nih.gov/pmc/articles/8371605"), "PMC8371605");
  assert.equal(pmcidOf("PMC11168924"), "PMC11168924");
  assert.equal(pmcidOf(undefined), null);
});

test("说明文件取第一张不是徽章的图，相对地址补全", () => {
  const md = "[![CI](https://img.shields.io/badge/x.svg)](x)\n<img src=\"docs/logo.png\">\n![overview](./assets/overview.png)\n![b](https://github.com/o/r/blob/main/fig.jpg)";
  assert.equal(readmeImage(md, "o/r"), "https://raw.githubusercontent.com/o/r/HEAD/assets/overview.png");
  assert.equal(readmeImage("![b](https://github.com/o/r/blob/main/fig.jpg)", "o/r"), "https://raw.githubusercontent.com/o/r/main/fig.jpg");
  assert.equal(readmeImage("no pictures", "o/r"), null);
});

test("给模型看的说明文件去掉代码和网址", () => {
  assert.equal(readmeText("# Title\n```bash\npip install x\n```\nSee [docs](https://x.y) at https://a.b now."), "Title\nSee docs at now.");
});

test("Nature 系论文的原图从出版社图片服务器补上，别的出版社不补", async () => {
  const { publisherImages } = await import("../refresh.ts");
  const xml = '<graphic xlink:href="41586_2024_7487_Fig1_HTML.jpg"/><graphic xlink:href="41586_2024_7487_Tab1_ESM.jpg"/>';
  const nature = publisherImages(xml, "10.1038/s41586-024-07487-w", new Map());
  assert.deepEqual([...nature.keys()], ["41586_2024_7487_Fig1_HTML"]);
  assert.match(nature.get("41586_2024_7487_Fig1_HTML")!, /^https:\/\/media\.springernature\.com\/lw685\/springer-static\/image\/art%3A10\.1038%2Fs41586-024-07487-w\/MediaObjects\/41586_2024_7487_Fig1_HTML\.png$/);
  assert.equal(publisherImages(xml, "10.1126/science.abc", new Map()).size, 0);
});

import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import { test } from "node:test";
import remarkGfm from "remark-gfm";
import { normalizeChatMarkdown } from "./normalizeChatMarkdown.js";

test("cleans escaped Markdown while preserving code fences", () => {
  const markdown = [
    String.raw`\### Comparison`,
    "",
    String.raw`\*\*Important\*\* and *italic* text.`,
    String.raw`See \[Page 1\].`,
    "",
    "| Term | Meaning |",
    "| --- | --- |",
    "| Evaporation | Liquid becomes vapor |",
    "",
    "- First point",
    "- Second point",
    "",
    "```js",
    String.raw`const escaped = \*keep this literal\*;`,
    "```",
  ].join("\n");

  const normalized = normalizeChatMarkdown(markdown);
  const html = renderToStaticMarkup(
    React.createElement(
      ReactMarkdown,
      { remarkPlugins: [remarkGfm] },
      normalized,
    ),
  );

  assert.match(normalized, /^### Comparison/);
  assert.equal(normalizeChatMarkdown(String.raw`\\### Repeated escape`), "### Repeated escape");
  assert.ok(normalized.includes("See [Page 1]."));
  assert.match(html, /<h3>Comparison<\/h3>/);
  assert.match(html, /<strong>Important<\/strong>/);
  assert.match(html, /<em>italic<\/em>/);
  assert.match(html, /<table>/);
  assert.match(html, /<ul>/);
  assert.match(html, /<pre><code class="language-js">/);
  assert.ok(normalized.includes(String.raw`const escaped = \*keep this literal\*;`));
});

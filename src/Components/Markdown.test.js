import { render } from "@testing-library/react";
import Markdown from "./Markdown";

const html = (text) => render(<Markdown>{text}</Markdown>).container.firstChild.innerHTML;

test("shows paragraphs, lists, bold and code", () => {
  expect(html("Use **bold** and `code`:\n- one\n- two\n\nEnd")).toBe("<p><span>Use <strong>bold</strong> and <code>code</code>:</span></p><ul><li>one</li><li>two</li></ul><p><span>End</span></p>");
  expect(html("Before\n```js\na\n\nb\n```\nAfter")).toBe("<p><span>Before</span></p><pre><code>a\n\nb</code></pre><p><span>After</span></p>");
});

test("shows a code block that is still being written", () => {
  expect(html("```js\nlet x")).toBe("<pre><code>let x</code></pre>");
});

test("never turns text into HTML", () => {
  expect(html("<img src=x onerror=alert(1)>")).toBe("<p><span>&lt;img src=x onerror=alert(1)&gt;</span></p>");
});

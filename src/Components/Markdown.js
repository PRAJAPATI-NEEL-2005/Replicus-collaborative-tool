// Shows simple Markdown: paragraphs, lists, **bold**, `code` and code blocks.
// It builds React elements, so nothing in the text can run as HTML.
const inline = (text) =>
  text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/).map((part, i) => {
    if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    return part;
  });

const block = (text, key) => {
  const lines = text.split("\n");
  const bullets = lines.every((l) => /^\s*[-*] /.test(l));
  const numbers = lines.every((l) => /^\s*\d+[.)] /.test(l));
  if (bullets || numbers) {
    const List = bullets ? "ul" : "ol";
    return <List key={key}>{lines.map((l, i) => <li key={i}>{inline(l.replace(/^\s*([-*]|\d+[.)]) /, ""))}</li>)}</List>;
  }
  const heading = lines.length === 1 && text.match(/^#{1,6} (.*)$/);
  if (heading) return <p key={key}><strong>{inline(heading[1])}</strong></p>;
  return <p key={key}>{lines.map((l, i) => <span key={i}>{i > 0 && <br />}{inline(l)}</span>)}</p>;
};

// Splits a paragraph where a list starts or ends
const splitLists = (text) => {
  const groups = [];
  const kind = (l) => (/^\s*[-*] /.test(l) ? "ul" : /^\s*\d+[.)] /.test(l) ? "ol" : "p");
  text.split("\n").forEach((line) => {
    const last = groups[groups.length - 1];
    if (last && kind(line) === last.kind) last.lines.push(line);
    else groups.push({ kind: kind(line), lines: [line] });
  });
  return groups.map((g) => g.lines.join("\n"));
};

const Markdown = ({ children }) => (
  <div className="markdown">
    {children.split(/(^```[^\n]*\n[\s\S]*?(?:^```[ \t]*$|$(?![\s\S])))/m).map((part, i) => {
      if (part.startsWith("```")) return <pre key={i}><code>{part.replace(/^```[^\n]*\n/, "").replace(/\n?```[ \t]*$/, "")}</code></pre>;
      return part.split(/\n{2,}/).map((p) => p.replace(/^\n+|\n+$/g, "")).filter((p) => p.trim())
        .flatMap(splitLists).map((p, j) => block(p, `${i}-${j}`));
    })}
  </div>
);

export default Markdown;

// Languages and their starter code, shared by the server and the client
const LANGUAGES = {
  javascript: {
    label: "JavaScript", ext: "js", runnable: true,
    template: `// Reads all the input, then prints a greeting
const input = require("fs").readFileSync(0, "utf8").trim();

function greet(name) {
  return "Hello, " + (name || "World") + "!";
}

console.log(greet(input));
`,
  },
  typescript: {
    label: "TypeScript", ext: "ts", runnable: true,
    template: `declare const require: any;
const input: string = require("fs").readFileSync(0, "utf8").trim();

function greet(name: string): string {
  return "Hello, " + (name || "World") + "!";
}

console.log(greet(input));
`,
  },
  python: {
    label: "Python", ext: "py", runnable: true,
    template: `import sys


def greet(name):
    return f"Hello, {name or 'World'}!"


print(greet(sys.stdin.read().strip()))
`,
  },
  java: {
    label: "Java", ext: "java", runnable: true,
    template: `import java.util.Scanner;

public class Main {
    static String greet(String name) {
        return "Hello, " + (name.isEmpty() ? "World" : name) + "!";
    }

    public static void main(String[] args) {
        Scanner scanner = new Scanner(System.in);
        String name = scanner.hasNextLine() ? scanner.nextLine().trim() : "";
        System.out.println(greet(name));
    }
}
`,
  },
  cpp: {
    label: "C++", ext: "cpp", runnable: true,
    template: `#include <iostream>
#include <string>
using namespace std;

int main() {
    string name;
    getline(cin, name);
    cout << "Hello, " << (name.empty() ? "World" : name) << "!" << endl;
    return 0;
}
`,
  },
  c: {
    label: "C", ext: "c", runnable: true,
    template: `#include <stdio.h>
#include <string.h>

int main(void) {
    char name[100] = "";
    if (fgets(name, sizeof name, stdin)) name[strcspn(name, "\\r\\n")] = 0;
    printf("Hello, %s!\\n", name[0] ? name : "World");
    return 0;
}
`,
  },
  php: {
    label: "PHP", ext: "php", runnable: true,
    template: `<?php
$name = trim(stream_get_contents(STDIN));

echo "Hello, " . ($name !== "" ? $name : "World") . "!\\n";
`,
  },
  html: {
    label: "HTML", ext: "html", runnable: false,
    template: `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>My page</title>
    <link rel="stylesheet" href="style.css" />
  </head>
  <body>
    <h1>Hello, World!</h1>
    <button id="button">Click me</button>
    <script src="script.js"></script>
  </body>
</html>
`,
  },
  css: {
    label: "CSS", ext: "css", runnable: false,
    template: `body {
  font-family: system-ui, sans-serif;
  margin: 2rem;
}
`,
  },
  json: { label: "JSON", ext: "json", runnable: false, template: `{\n  "name": "example"\n}\n` },
  xml: { label: "XML", ext: "xml", runnable: false, template: `<?xml version="1.0" encoding="UTF-8"?>\n<root></root>\n` },
  sql: { label: "SQL", ext: "sql", runnable: false, template: `SELECT 1;\n` },
  markdown: { label: "Text / Markdown", ext: "md", runnable: false, template: `# Notes\n` },
};

const languageOf = (fileName) => {
  const ext = fileName.split(".").pop().toLowerCase();
  const aliases = { jsx: "javascript", mjs: "javascript", cjs: "javascript", tsx: "typescript", htm: "html", cc: "cpp", h: "c", hpp: "cpp", txt: "markdown", yml: "markdown" };
  return Object.keys(LANGUAGES).find((id) => LANGUAGES[id].ext === ext) || aliases[ext] || "markdown";
};

// The files a new room starts with
const starterFiles = (language) => {
  if (language === "html") {
    return [
      { name: "index.html", language: "html", content: LANGUAGES.html.template },
      { name: "style.css", language: "css", content: LANGUAGES.css.template },
      { name: "script.js", language: "javascript", content: `document.getElementById("button").addEventListener("click", () => {\n  alert("Hello!");\n});\n` },
    ];
  }
  const { ext, template } = LANGUAGES[language];
  return [{ name: language === "java" ? "Main.java" : `main.${ext}`, language, content: template }];
};

// Letters, numbers and a few symbols, with / for folders. No empty, "." or ".." parts.
const isValidFileName = (name) =>
  typeof name === "string" && name.length <= 100 && /^[\w\-. ()[\]@+]+(\/[\w\-. ()[\]@+]+)*$/.test(name) &&
  name.split("/").every((part) => part.trim() && !/^\.+$/.test(part));

module.exports = { LANGUAGES, languageOf, starterFiles, isValidFileName, MAX_FILES: 30 };

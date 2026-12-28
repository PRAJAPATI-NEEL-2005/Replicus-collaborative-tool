import { duration } from "./time";

export const DECISIONS = { strong_yes: "Strong yes", yes: "Yes", no: "No", strong_no: "Strong no" };

const fence = (content) => "`".repeat(Math.max(3, ...(content.match(/`+/g) || []).map((run) => run.length + 1)));

export const interviewLength = ({ startedAt, endedAt }) => (startedAt && endedAt ? duration(new Date(endedAt) - new Date(startedAt)) : null);

export const reportMarkdown = (r) => [
  `# Interview report: ${r.name}`,
  [
    r.interview.startedAt && `- Date: ${new Date(r.interview.startedAt).toLocaleString()}`,
    interviewLength(r.interview) && `- Length: ${interviewLength(r.interview)} (planned ${r.interview.minutes}:00)`,
    `- Interviewers: ${r.people.filter((p) => p.role === "host").map((p) => p.name).join(", ")}`,
    `- Others in the room: ${r.people.filter((p) => p.role !== "host").map((p) => p.name).join(", ") || "none"}`,
  ].filter(Boolean).join("\n"),
  `## Question${r.brief.title ? `: ${r.brief.title}` : ""}`,
  r.brief.text || "None",
  "## Interviewers' notes",
  ...(r.notes.length ? r.notes.map((n) => [
    `### ${n.name}`,
    [n.decision && `Decision: ${DECISIONS[n.decision]}`, n.rating && `Rating: ${n.rating}/5`].filter(Boolean).join(" · "),
    n.text,
  ].filter(Boolean).join("\n\n")) : ["None"]),
  "## Runs",
  r.runs.length
    ? r.runs.map((run) => `- ${new Date(run.at).toLocaleTimeString()} ${run.name}: ${run.tests ? `tests ${run.tests.passed}/${run.tests.total} passed` : "ran the code"} (${run.language})`).join("\n")
    : "None",
  "## Code",
  ...r.files.map((f) => `### ${f.name}\n\n${fence(f.content)}${f.language}\n${f.content}\n${fence(f.content)}`),
].join("\n\n") + "\n";

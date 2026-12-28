// Runs code with the JDoodle API
const axios = require("axios");
const { transform } = require("sucrase");
const { HttpError } = require("./errors");
const { useDaily, usePerMinute } = require("./limits");

const RUNS_PER_DAY = Number(process.env.RUNS_PER_DAY) || 50;
const RUNS_PER_MINUTE = 10;

const JDOODLE = {
  javascript: ["nodejs", "4"],
  typescript: ["nodejs", "4"],
  python: ["python3", "3"],
  java: ["java", "4"],
  cpp: ["cpp17", "0"],
  c: ["c", "5"],
  php: ["php", "4"],
};

const TIMED_OUT = "The program took too long and was stopped. Look for a loop that never ends. If the program reads input, the input can't be empty.";

const canRun = (language) => Object.hasOwn(JDOODLE, language);

// Protects the JDoodle credits. Each test case uses one, so it counts as one run.
const countRuns = async (userId, runs) => {
  usePerMinute("run", userId, RUNS_PER_MINUTE, `You can run code ${RUNS_PER_MINUTE} times per minute. Wait a moment and try again.`);
  await useDaily("run", userId, RUNS_PER_DAY, `This would go over your daily limit of ${RUNS_PER_DAY} runs. Each test case counts as one run.`, runs);
};

const execute = async (language, code, stdin = "") => {
  const [name, versionIndex] = JDOODLE[language];
  let script = code;

  if (language === "typescript") {
    try {
      script = transform(code, { transforms: ["typescript"] }).code;
    } catch (error) {
      return { output: `TypeScript error: ${error.message}`, failed: true };
    }
  }

  try {
    const { data } = await axios.post("https://api.jdoodle.com/v1/execute", {
      clientId: process.env.JDOODLE_CLIENT_ID,
      clientSecret: process.env.JDOODLE_CLIENT_SECRET,
      script, stdin, language: name, versionIndex,
    }, { timeout: 30000 });
    const output = String(data.output ?? "");
    // JDoodle's own message is about its website
    if (/^\s*JDoodle - Timeout/.test(output)) return { output: TIMED_OUT, failed: true };
    return { output, cpuTime: data.cpuTime, memory: data.memory };
  } catch (error) {
    console.error("JDoodle failed:", error.response?.status, error.response?.data?.error || error.message);
    if (error.response?.status === 429) throw new HttpError(503, "Code running has reached its limit for today. Try again tomorrow.");
    throw new HttpError(502, "The code runner isn't responding. Try again in a moment.");
  }
};

// Ignores spaces at line ends and blank lines at the end
const normalize = (text) => text.replace(/\r\n/g, "\n").split("\n").map((line) => line.trimEnd()).join("\n").trimEnd();

const runTests = async (language, code, tests) => {
  const results = new Array(tests.length);
  let next = 0;
  const worker = async () => {
    while (next < tests.length) {
      const i = next++;
      const { output } = await execute(language, code, tests[i].input);
      results[i] = { id: tests[i].id, name: tests[i].name, hidden: tests[i].hidden, passed: normalize(output) === normalize(tests[i].expected), output };
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return results;
};

module.exports = { canRun, countRuns, execute, runTests, normalize };

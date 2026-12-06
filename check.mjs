/**
 * Public GitHub Action entrypoint.
 *
 * Reads `.github/workflows/*.yml` from the checkout and posts them to the
 * free HTTP check. It does not contain the checker. Findings are written as
 * workflow annotations and, on a pull request, as a comment.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const workspace = process.env.GITHUB_WORKSPACE || process.cwd();
const endpoint = process.env.ENDPOINT;
const token = process.env.GITHUB_TOKEN || "";
const repository = process.env.GITHUB_REPOSITORY || "";
const eventName = process.env.GITHUB_EVENT_NAME || "";
const prNumber = process.env.PR_NUMBER || "";
const failOn = (process.env.FAIL_ON || "none").toLowerCase();

if (!endpoint) {
  console.log("::error::ENDPOINT is not set.");
  process.exit(1);
}

const files = await workflowFiles(workspace);
if (files.length === 0) {
  console.log("::warning::No workflow YAML files were found in .github/workflows.");
  process.exit(0);
}

const reports = [];
for (let index = 0; index < files.length; index += 10) {
  const batch = files.slice(index, index + 10);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      workflows: batch.map((file) => ({ filename: file.name, content: file.content })),
    }),
  });
  const body = await response.json().catch(() => ({}));
  if (response.status === 402 || response.status === 429) {
    console.log(
      `::warning::The free daily quota is used up (${response.status}). Paid checks are POST /v1/check at the same host, $0.005 via x402.`,
    );
    process.exit(0);
  }
  if (!response.ok) {
    console.log(`::error::The cost check returned HTTP ${response.status}.`);
    process.exit(1);
  }
  reports.push(...(Array.isArray(body.results) ? body.results : []));
}

let fail = false;
const lines = ["### Workflow cost check", ""];
for (const file of reports) {
  lines.push(`#### \`${file.filename}\``);
  if (file.error) {
    lines.push("", file.error, "");
    console.log(`::warning file=${workflowPath(file.filename)}::${oneLine(file.error)}`);
    continue;
  }
  const findings = Array.isArray(file.findings) ? file.findings : [];
  if (findings.length === 0) {
    lines.push("", "No findings.", "");
    continue;
  }
  for (const finding of findings) {
    const level = finding.severity === "info" ? "notice" : "warning";
    const title = finding.ruleId || finding.title || "finding";
    console.log(
      `::${level} file=${workflowPath(file.filename)},title=${title}::${oneLine(finding.message || finding.title)}`,
    );
    lines.push(`- **${finding.severity}** ${finding.title}: ${finding.message}`);
    if (finding.fix) lines.push("", "```yaml", String(finding.fix), "```", "");
    if (failOn === "high" && finding.severity === "high") fail = true;
    if (failOn === "warning" && (finding.severity === "high" || finding.severity === "warning")) fail = true;
  }
}

if (eventName === "pull_request" && prNumber && token && repository) {
  const comment = await fetch(`https://api.github.com/repos/${repository}/issues/${prNumber}/comments`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github+json",
      "content-type": "application/json",
      "user-agent": "levykit-ci-cost-check",
    },
    body: JSON.stringify({ body: lines.join("\n") }),
  });
  if (!comment.ok) {
    console.log(`::warning::Could not comment on the pull request (HTTP ${comment.status}).`);
  }
}

process.exit(fail ? 1 : 0);

async function workflowFiles(root) {
  const directory = path.join(root, ".github", "workflows");
  let names = [];
  try {
    names = await readdir(directory);
  } catch {
    return [];
  }
  const chosen = names.filter((name) => name.endsWith(".yml") || name.endsWith(".yaml")).sort();
  const files = [];
  for (const name of chosen) {
    files.push({
      name,
      content: await readFile(path.join(directory, name), "utf8"),
    });
  }
  return files;
}

function workflowPath(filename) {
  const base = path.basename(String(filename || "workflow.yml"));
  return `.github/workflows/${base}`;
}

function oneLine(value) {
  return String(value ?? "")
    .replaceAll("\r", " ")
    .replaceAll("\n", " ")
    .replaceAll("%", "%25");
}

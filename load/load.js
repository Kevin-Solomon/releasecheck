import http from "k6/http";
import exec from "k6/execution";
import { check, sleep } from "k6";
import { Rate, Trend } from "k6/metrics";

const BASE = (__ENV.BASE_URL || "http://localhost:4000").replace(/\/$/, "");
const VUS = Number(__ENV.VUS || 100);
const RAMP = Number(__ENV.RAMP || 10);
const HOLD = Number(__ENV.HOLD || 30);

const failed = new Rate("failed");
const latency = new Trend("latency", true);
const byOperation = Object.fromEntries(["list", "open", "save"].map((name) => [name, new Trend(`latency_${name}`, true)]));

export const options = {
  scenarios: {
    users: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: `${RAMP}s`, target: VUS },
        { duration: `${HOLD}s`, target: VUS },
      ],
      gracefulRampDown: "0s",
      gracefulStop: "15s",
    },
  },
  thresholds: { latency: ["p(95)<1000"], failed: ["rate<0.01"] },
  summaryTrendStats: ["med", "p(95)", "p(99)", "max"],
};

const LIST = `query Releases($after: String) {
  releases(first: 20, after: $after) { nodes { id name date status } endCursor hasNextPage }
}`;
const FIELDS = "id name date status additionalInfo steps { key label completed }";
const OPEN = `query Release($id: ID!) { release(id: $id) { ${FIELDS} } }`;
const SAVE = `mutation UpdateRelease($id: ID!, $input: UpdateReleaseInput!) {
  updateRelease(id: $id, input: $input) { ${FIELDS} }
}`;

function gql(name, query, variables) {
  const response = http.post(`${BASE}/graphql`, JSON.stringify({ query, variables }), {
    headers: { "content-type": "application/json" },
    tags: { name },
    timeout: "10s",
  });
  let data = null;
  try {
    const body = response.json();
    if (response.status === 200 && !body.errors) data = body.data;
  } catch {}
  if (exec.instance.currentTestRunDuration > RAMP * 1000) {
    failed.add(data === null);
    latency.add(response.timings.duration);
    byOperation[name].add(response.timings.duration);
  }
  check(data, { "answered without errors": (value) => value !== null });
  return data;
}

const pick = (items) => items[Math.floor(Math.random() * items.length)];
// THINK=0 removes the pauses, to measure raw throughput instead of realistic users.
const THINK = Number(__ENV.THINK || 1);
const think = () => THINK && sleep(THINK * (0.5 + Math.random()));

export default function () {
  const list = gql("list", LIST, {});
  think();
  if (!list || !list.releases.nodes.length) return;

  const { id } = pick(list.releases.nodes);
  const opened = gql("open", OPEN, { id });
  think();
  if (!opened || !opened.release || Math.random() >= 0.3) return;

  const step = pick(opened.release.steps);
  gql("save", SAVE, { id, input: { steps: [{ key: step.key, completed: !step.completed }] } });
  think();
}

export function handleSummary({ metrics }) {
  const ms = (value) => (value === undefined ? "n/a" : `${value.toFixed(value < 10 ? 1 : 0)} ms`);
  const values = metrics.latency ? metrics.latency.values : {};
  const failures = metrics.failed ? metrics.failed.values : { rate: 1, passes: 0, fails: 0 };
  const total = failures.passes + failures.fails;
  const healthy = values["p(95)"] < 1000 && failures.rate < 0.01;
  const detail = (name) => {
    const found = metrics[`latency_${name}`] ? metrics[`latency_${name}`].values : {};
    return ["med", "p(95)", "p(99)"]
      .map((stat) => `${name}_${stat === "med" ? "p50" : stat.replace(/[()]/g, "")}=${ms(found[stat])}`)
      .join("  ");
  };
  const line = [
    `users=${VUS}`,
    `rps=${(total / HOLD).toFixed(0)}`,
    `p50=${ms(values.med)}`,
    `p95=${ms(values["p(95)"])}`,
    `p99=${ms(values["p(99)"])}`,
    `failed=${(failures.rate * 100).toFixed(2)}%`,
    healthy ? "HEALTHY" : "BROKEN",
    ...(__ENV.DETAIL === "1" ? ["list", "open", "save"].map(detail) : []),
  ].join("  ");
  return { stdout: `${line}\n` };
}

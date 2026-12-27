export const STEPS = [
  { key: "PRS_MERGED", column: "prs_merged", label: "All relevant GitHub pull requests have been merged" },
  { key: "CHANGELOG_UPDATED", column: "changelog_updated", label: "CHANGELOG.md files have been updated" },
  { key: "TESTS_PASSING", column: "tests_passing", label: "All tests are passing" },
  { key: "GITHUB_RELEASE_CREATED", column: "github_release_created", label: "Releases in GitHub created" },
  { key: "DEPLOYED_TO_DEMO", column: "deployed_to_demo", label: "Deployed in demo" },
  { key: "TESTED_IN_DEMO", column: "tested_in_demo", label: "Tested thoroughly in demo" },
  { key: "DEPLOYED_TO_PRODUCTION", column: "deployed_to_production", label: "Deployed in production" },
] as const;

export type StepKey = (typeof STEPS)[number]["key"];
export type StepColumn = (typeof STEPS)[number]["column"];
export type Status = "PLANNED" | "ONGOING" | "DONE";

export function computeStatus(completed: readonly boolean[]): Status {
  const count = completed.filter(Boolean).length;
  if (count === 0) return "PLANNED";
  return count === completed.length ? "DONE" : "ONGOING";
}

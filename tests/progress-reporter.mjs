// Stryker reporter that keeps the progress of the run in
// ~/.cache/mutation-progress.json, for a viewer outside the run.
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

const FILE = join(homedir(), ".cache", "mutation-progress.json");

class ProgressFileReporter {
  #names = new Map();
  #planned = new Set();
  #state = {
    phase: "preparing",
    tested: 0,
    total: 0,
    survived: 0,
    timedOut: 0,
    mutant: "",
    test: "",
    startedAt: Date.now(),
    updatedAt: 0,
  };

  constructor() {
    this.#write();
  }

  onDryRunCompleted({ result }) {
    for (const { id, name, fileName } of result.tests ?? []) {
      const file = fileName ? `${basename(fileName)} › ` : "";
      this.#names.set(id, `${file}${name}`);
    }
  }

  onMutationTestingPlanReady({ mutantPlans }) {
    for (const { plan, mutant } of mutantPlans) {
      if (plan === "Run") this.#planned.add(mutant.id);
    }
    this.#state.phase = "running";
    this.#state.total = this.#planned.size;
    this.#write();
  }

  onMutantTested(result) {
    if (!this.#planned.has(result.id)) return;
    const { fileName, location, mutatorName, status } = result;
    const [test] = result.killedBy ?? result.coveredBy ?? [];
    this.#state.tested++;
    if (status === "Survived") this.#state.survived++;
    if (status === "Timeout") this.#state.timedOut++;
    const place = `${basename(fileName)}:${location.start.line}`;
    this.#state.mutant = `${place} ${mutatorName}`;
    this.#state.test = this.#names.get(test) ?? "";
    this.#write();
  }

  onMutationTestReportReady() {
    this.#state.phase = "done";
    this.#write();
  }

  // The progress is a courtesy: failing to write it never stops the run
  #write() {
    this.#state.updatedAt = Date.now();
    try {
      mkdirSync(dirname(FILE), { recursive: true });
      writeFileSync(FILE, JSON.stringify(this.#state));
    } catch {
      return;
    }
  }
}

export const strykerPlugins = [
  {
    kind: "Reporter",
    name: "progress-file",
    injectableClass: ProgressFileReporter,
  },
];

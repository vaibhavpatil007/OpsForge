import { describe, expect, it } from "vitest";
import { coversPoint, evaluateAnswer, evaluateChoice, evaluateRubric, type QuestionForEval } from "../src/interview/evaluate";

const open: QuestionForEval = {
  title: "Exit 137",
  scenarioMd: "",
  promptMd: "Why did it die?",
  options: null,
  correctOptionId: null,
  referenceAnswerMd: "OOM",
  keyPoints: [
    { point: "SIGKILL from the OOM killer", keywords: ["oom", "sigkill"] },
    { point: "Check State.OOMKilled", keywords: ["oomkilled"] },
    { point: "Raise the memory limit", keywords: ["--memory", "memory limit"] },
  ],
};

const mcq: QuestionForEval = { ...open, options: [{ id: "a", text: "x" }, { id: "b", text: "y" }], correctOptionId: "b" };

describe("evaluateChoice", () => {
  it("scores the correct option 100", () => expect(evaluateChoice(mcq, "b").score).toBe(100));
  it("scores a wrong option 0 and reports it", () => {
    const e = evaluateChoice(mcq, "a");
    expect(e.score).toBe(0);
    expect(e.verdict).toBe("incorrect");
    expect(e.incorrect[0]).toContain("x");
  });
  it("handles no selection", () => expect(evaluateChoice(mcq, null).feedback).toMatch(/No option/));
});

describe("evaluateRubric", () => {
  it("scores by key-point coverage", () => {
    const e = evaluateRubric(open, "The kernel OOM killer sent SIGKILL; I would check OOMKilled in docker inspect.");
    expect(e.covered).toHaveLength(2);
    expect(e.missing).toEqual(["Raise the memory limit"]);
    expect(e.score).toBe(67);
    expect(e.verdict).toBe("partial");
  });
  it("rejects very short answers", () => expect(evaluateRubric(open, "oom").score).toBe(0));
  it("labels itself as a heuristic", () => expect(evaluateRubric(open, "a long enough answer about memory limit").feedback).toMatch(/heuristic/));
});

describe("coversPoint", () => {
  it("matches short keywords as whole words only", () => {
    const kp = { point: "use -p", keywords: ["ci"] };
    expect(coversPoint("we run it in ci pipelines", kp)).toBe(true);
    expect(coversPoint("a decision was made", kp)).toBe(false);
  });
  it("is case-insensitive", () => expect(coversPoint("Use NAMESPACES and cgroups", { point: "ns", keywords: ["namespace"] })).toBe(true));
});

describe("evaluateAnswer", () => {
  it("uses exact grading for choice questions even with an AI provider", async () => {
    const ai = { name: "fake", model: "m", complete: async () => { throw new Error("must not be called"); } };
    expect((await evaluateAnswer(mcq, { answer: "", selectedOptionId: "b" }, ai)).evaluator).toBe("mcq");
  });
  it("falls back to the rubric when the AI response is unusable", async () => {
    const ai = { name: "fake", model: "m", complete: async () => "not json" };
    const e = await evaluateAnswer(open, { answer: "The OOM killer sent SIGKILL because of the memory limit." }, ai);
    expect(e.evaluator).toBe("rubric");
  });
  it("uses and clamps AI scores", async () => {
    const ai = { name: "fake", model: "m", complete: async () => '```json\n{"score": 140, "covered": ["a"], "missing": [], "incorrect": [], "feedback": "ok", "improvedAnswer": "better"}\n```' };
    const e = await evaluateAnswer(open, { answer: "The OOM killer sent SIGKILL because of the memory limit." }, ai);
    expect(e.evaluator).toBe("ai");
    expect(e.score).toBe(100);
    expect(e.improvedAnswerMd).toBe("better");
  });
});

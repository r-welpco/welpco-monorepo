import { expect, it } from "vitest";
import { handleIssue, suggestHandles } from "./profile-handle";

it("offers editable, valid short links from public names and localized services", () => {
  expect(suggestHandles("Élodie M.", "Soins à domicile")).toEqual(["elodie-m", "elodie-soins-a-domicile"]);
  expect(suggestHandles("Jean", "a".repeat(31))).toEqual(["jean"]);
  expect(suggestHandles("李", "Cleaning")).toEqual([]);
  expect(suggestHandles("Ana")).toEqual(["ana"]);
});

it("matches claim validation without silently changing a typed name", () => {
  expect(handleIssue(" Marie-M ")).toBeNull();
  expect(handleIssue(" ")).toBe("required");
  expect(handleIssue("ab")).toBe("length");
  expect(handleIssue("a".repeat(31))).toBe("length");
  expect(handleIssue("a".repeat(30))).toBeNull();
  for (const name of ["-marie", "marie m", "émile", "name/path"]) expect(handleIssue(name)).toBe("format");
});

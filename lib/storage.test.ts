import { deleteJar, JARS_STORAGE_KEY, type Jar } from "./storage";

const target: Jar = {
  id: "target",
  name: "Read",
  target: 5,
  color: "mint",
  marbles: ["2026-06-08"],
  createdAt: "2026-06-01T12:00:00.000Z",
};

describe("deleteJar", () => {
  beforeEach(() => localStorage.clear());

  it("removes every copy of the ID while preserving survivors in both lists", () => {
    const active = { ...target, id: "active" };
    const completedAt = "2026-06-09T12:00:00.000Z";
    const trophy = { ...target, id: "trophy", completedAt };
    localStorage.setItem(
      JARS_STORAGE_KEY,
      JSON.stringify({
        jars: [active, target],
        completed: [{ ...target, completedAt }, trophy],
      }),
    );

    deleteJar(target.id);

    expect(JSON.parse(localStorage.getItem(JARS_STORAGE_KEY) ?? "null")).toEqual({
      jars: [active],
      completed: [trophy],
    });
  });

  it("does not rewrite legacy storage when the ID is absent", () => {
    const before = JSON.stringify([target]);
    localStorage.setItem(JARS_STORAGE_KEY, before);

    expect(() => deleteJar("missing")).not.toThrow();

    expect(localStorage.getItem(JARS_STORAGE_KEY)).toBe(before);
  });
});

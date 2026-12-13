import { computeLongestStreak, computeStreak, isValidDateKey, type Marble } from "./streak";

describe("computeStreak", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-10T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns 0 for an empty jar", () => {
    expect(computeStreak([])).toBe(0);
  });

  it("counts only today as a one-day streak", () => {
    expect(computeStreak(["2026-06-10"])).toBe(1);
  });

  it("counts today and yesterday as a two-day streak", () => {
    expect(computeStreak(["2026-06-09", "2026-06-10"])).toBe(2);
  });

  it.each([1, 23])("counts local calendar days at %i:00", (hour) => {
    vi.setSystemTime(new Date(2026, 5, 10, hour));

    expect(
      computeStreak([
        "2026-06-08",
        "2026-06-09",
        { date: "2026-06-10", at: new Date().toISOString() },
        "2026-06-10",
      ]),
    ).toBe(3);
    expect(computeStreak(["2026-06-08", "2026-06-09"])).toBe(2);
    expect(computeStreak(["2026-06-08"])).toBe(0);
  });

  it.each([
    [2026, 0, 1, ["2025-12-30", "2025-12-31", "2026-01-01"]],
    [2024, 2, 1, ["2024-02-28", "2024-02-29", "2024-03-01"]],
    [2026, 2, 9, ["2026-03-07", "2026-03-08", "2026-03-09"]],
    [2026, 10, 2, ["2026-10-31", "2026-11-01", "2026-11-02"]],
  ] as const)(
    "counts across calendar and DST boundaries ending on %i/%i/%i",
    (year, month, day, dates) => {
      vi.setSystemTime(new Date(year, month, day, 1));

      expect(computeStreak([...dates])).toBe(3);
    },
  );

  it("counts a five-day streak through today", () => {
    expect(
      computeStreak([
        "2026-06-06",
        "2026-06-07",
        "2026-06-08",
        "2026-06-09",
        "2026-06-10",
      ]),
    ).toBe(5);
  });

  it("keeps yesterday's streak while today has no marble yet", () => {
    const throughYesterday = ["2026-06-07", "2026-06-08", "2026-06-09"];

    expect(computeStreak(throughYesterday)).toBe(3);
    expect(computeStreak([...throughYesterday, "2026-06-10"])).toBe(4);
  });

  it("returns 0 when neither today nor yesterday has a marble", () => {
    expect(computeStreak(["2026-06-06", "2026-06-07", "2026-06-08"])).toBe(0);
  });

  it("counts only from today back to a mid-history gap", () => {
    expect(
      computeStreak([
        "2026-06-05",
        "2026-06-06",
        "2026-06-08",
        "2026-06-09",
        "2026-06-10",
      ]),
    ).toBe(3);
  });

  it("supports stored marble objects and ignores invalid legacy ids", () => {
    const marbles: Marble[] = [
      "legacy-id",
      { date: "2026-06-08", at: "2026-06-08T12:00:00.000Z" },
      { date: "2026-06-09", at: "2026-06-09T12:00:00.000Z" },
      { date: "2026-06-10", at: "2026-06-10T12:00:00.000Z" },
    ];

    expect(computeStreak(marbles)).toBe(3);
  });

  it("returns a finite non-negative integer for malformed stored marbles", () => {
    const streak = computeStreak([
      "",
      "legacy-id",
      "2026-06-99",
      {},
      { date: undefined },
      { date: null },
      { date: Number.NaN },
      { date: "not-a-date" },
    ] as unknown as Marble[]);

    expect(Number.isFinite(streak)).toBe(true);
    expect(Number.isInteger(streak)).toBe(true);
    expect(streak).toBeGreaterThanOrEqual(0);
    expect(streak).toBe(0);
  });

  it("accepts only real calendar days as date keys", () => {
    expect(
      ["2024-02-29", "2025-02-29", "2026-02-30", "2026-13-01", "2026-6-1"].filter(
        isValidDateKey,
      ),
    ).toEqual(["2024-02-29"]);
  });

  it("returns 0 for marbles only from old dates", () => {
    expect(computeStreak(["2026-05-01", "2026-05-02"])).toBe(0);
  });
});

describe("computeLongestStreak", () => {
  it("returns 0 for an empty jar", () => {
    expect(computeLongestStreak([])).toBe(0);
  });

  it("returns 1 for a single saved day", () => {
    expect(computeLongestStreak(["2025-05-01"])).toBe(1);
  });

  it("finds the longer historical run across a month boundary", () => {
    expect(
      computeLongestStreak([
        "2025-03-02",
        "2025-04-02",
        "2025-02-27",
        "2025-03-01",
        "2025-02-29",
        { date: "2025-02-28", at: "2025-03-01T01:00:00.000Z" },
        "2025-04-01",
        "2025-03-01",
      ]),
    ).toBe(4);
  });
});

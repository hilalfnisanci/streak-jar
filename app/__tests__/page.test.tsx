import { render, screen, within } from "@testing-library/react";

import { getLocalDateKey } from "../../lib/local-date";
import { JARS_STORAGE_KEY, type Jar } from "../../lib/storage";
import Home from "../page";

function getDateKey(offsetDays: number) {
  const date = new Date();

  date.setDate(date.getDate() + offsetDays);

  return getLocalDateKey(date);
}

describe("Home", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the streak through today at local 01:00", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 10, 1));
    localStorage.setItem(
      JARS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "jar-1",
          name: "Daily reading",
          target: 30,
          color: "mint",
          marbles: ["2026-06-08", "2026-06-09", "2026-06-10"],
          createdAt: "2026-06-01T12:00:00.000Z",
        },
      ]),
    );

    render(<Home />);

    expect(screen.getByLabelText("3 day streak")).toHaveTextContent("🔥3");
  });

  it("renders the empty state when there are no jars", () => {
    render(<Home />);

    expect(
      screen.getByText(
        "Your jars will appear here. First marble's just a tap away.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Create your first jar" }),
    ).toHaveAttribute("href", "/jars/new");
    expect(screen.queryByText(/Weekly recap/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Hedefe /)).not.toBeInTheDocument();
  });

  it("keeps the empty state and leaves an unreadable record unchanged", () => {
    const raw = "{invalid JSON";
    localStorage.setItem(JARS_STORAGE_KEY, raw);

    render(<Home />);

    expect(
      screen.getByRole("link", { name: "Create your first jar" }),
    ).toHaveAttribute("href", "/jars/new");
    expect(screen.queryByText(/^Hedefe /)).not.toBeInTheDocument();
    expect(localStorage.getItem(JARS_STORAGE_KEY)).toBe(raw);
  });

  describe("weekly recap card", () => {
    function seedJars(jars: object[], completed: object[] = []) {
      localStorage.setItem(JARS_STORAGE_KEY, JSON.stringify({ jars, completed }));
    }

    function getRecapCard() {
      return screen.getByRole("link", { name: /^Weekly recap, / });
    }

    beforeEach(() => {
      // Tue Nov 10, 2026: last week is Nov 2 – 8, this week is Nov 9 – 15.
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 10, 10, 12));
    });

    it("summarises last week under Your jars and opens the recap (AC1)", () => {
      seedJars(
        [
          {
            id: "jar-1",
            name: "Morning pages",
            target: 60,
            color: "coral",
            marbles: [
              "2026-11-02",
              "2026-11-03",
              "2026-11-04",
              { date: "2026-11-05", at: "2026-11-05T06:00:00.000Z" },
              "2026-11-06",
              "2026-11-07",
              "2026-11-08",
            ],
            createdAt: "2026-10-01T09:00:00.000Z",
          },
        ],
        [
          {
            id: "jar-2",
            name: "Drink water",
            target: 4,
            color: "sky",
            marbles: ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05"],
            createdAt: "2026-10-01T09:00:00.000Z",
            completedAt: "2026-11-05T15:00:00.000Z",
          },
        ],
      );

      render(<Home />);

      const card = getRecapCard();

      expect(card).toHaveAttribute("href", "/recap");
      expect(within(card).getByText("Weekly recap · Nov 2 – 8")).toBeInTheDocument();
      expect(within(card).getByText("11 marbles last week")).toBeInTheDocument();
      expect(
        within(card).getByText("1 jar filled every day · badge ready"),
      ).toBeInTheDocument();
      expect(
        screen
          .getByRole("heading", { name: "Your jars" })
          .compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it("calls out a quiet week kindly (AC8)", () => {
      seedJars([
        {
          id: "jar-1",
          name: "Morning pages",
          target: 60,
          color: "coral",
          marbles: ["2026-10-27", "2026-10-28"],
          createdAt: "2026-10-01T09:00:00.000Z",
        },
      ]);

      render(<Home />);

      const card = getRecapCard();

      expect(within(card).getByText("Last week was quiet")).toBeInTheDocument();
      expect(
        within(card).getByText(
          "No marbles Nov 2 – 8. A fresh week started Monday.",
        ),
      ).toBeInTheDocument();
      expect(card).toHaveAccessibleName(
        "Weekly recap, Nov 2 – 8. Last week was quiet. No marbles Nov 2 – 8. A fresh week started Monday. Open recap",
      );
    });

    it("opens this week when no week has finished yet (AC10)", () => {
      seedJars([
        {
          id: "jar-1",
          name: "Guitar practice",
          target: 30,
          color: "butter",
          marbles: ["2026-11-09", "2026-11-10"],
          createdAt: "2026-11-09T09:00:00.000Z",
        },
      ]);

      render(<Home />);

      const card = getRecapCard();

      expect(card).toHaveAttribute("href", "/recap?week=this");
      expect(within(card).getByText("Weekly recap · Nov 9 – 15")).toBeInTheDocument();
      expect(
        within(card).getByText("Your first recap arrives Monday"),
      ).toBeInTheDocument();
      expect(within(card).getByText("See this week so far")).toBeInTheDocument();
    });
  });

  it("uses the total marble count across storage formats, regardless of gaps or time", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 10, 12));
    const reading = {
      id: "jar-1",
      name: "Daily reading",
      target: 30,
      color: "mint",
      // 25 marbles on 24 different days, but only a three-day streak.
      marbles: [
        getDateKey(0),
        getDateKey(-1),
        getDateKey(-2),
        getDateKey(-2),
        ...Array.from({ length: 21 }, (_, index) => getDateKey(-4 - 2 * index)),
      ],
      createdAt: "2026-04-01T12:00:00.000Z",
    };
    const otherJars: Jar[] = [
      { ...reading, id: "jar-2", name: "Morning walk", target: 20, color: "coral", marbles: [] },
      { ...reading, id: "jar-3", name: "Water plants", target: 10, color: "sage", marbles: [] },
    ];
    const legacy = JSON.stringify([reading, ...otherJars]);
    localStorage.setItem(JARS_STORAGE_KEY, legacy);

    function expectReadingProgress(raw: string) {
      const card = screen.getByRole("link", { name: "Open Daily reading" });
      expect(within(card).getByText("25 / 30")).toBeVisible();
      expect(within(card).getByText("Hedefe 5 gün")).toBeVisible();
      expect(localStorage.getItem(JARS_STORAGE_KEY)).toBe(raw);
      return card;
    }

    const { unmount } = render(<Home />);
    const card = expectReadingProgress(legacy);
    expect(screen.getByRole("heading", { name: "Your jars" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /^Open / })).toHaveLength(3);
    expect(card).toHaveAttribute("href", "/jar?id=jar-1");
    expect(within(card).getByText("Hedefe 5 gün")).toHaveAttribute("lang", "tr");
    expect(
      within(card).getByRole("img", { name: "Daily reading jar is 83% full" }),
    ).toBeInTheDocument();
    expect(within(card).getByLabelText("3 day streak")).toHaveTextContent("🔥3");
    expect(screen.getByRole("link", { name: "+ New jar" })).toHaveAttribute(
      "href",
      "/jars/new",
    );
    unmount();

    vi.setSystemTime(new Date(2026, 5, 11, 12));
    const nextDay = render(<Home />);
    expectReadingProgress(legacy);
    nextDay.unmount();

    const mixedReading = {
      ...reading,
      marbles: reading.marbles.map((date, index) =>
        index % 2 === 0 ? { date, at: `${date}T12:00:00.000Z` } : date,
      ),
    };
    const current = JSON.stringify({ jars: [mixedReading, ...otherJars], completed: [] });
    localStorage.setItem(JARS_STORAGE_KEY, current);
    render(<Home />);
    expectReadingProgress(current);
  });

  it("describes each card's own goal without saving or celebrating a full jar", () => {
    const days = ["01", "02", "03", "04", "05", "06"].map((day) => `2026-06-${day}`);
    const cases = [
      { name: "Empty", count: 0, status: "Hedefe 5 gün" },
      { name: "Nearly full", count: 4, status: "Hedefe 1 gün" },
      { name: "Full", count: 5, status: "Hedefe ulaşıldı" },
      { name: "Over target", count: 6, status: "Hedefe ulaşıldı" },
    ];
    const jars = cases.map(({ name, count }, index): Jar => ({
      id: `jar-${index}`,
      name,
      target: 5,
      color: "mint",
      marbles: days.slice(0, count),
      createdAt: "2026-06-01T00:00:00.000Z",
    }));
    const raw = JSON.stringify({ jars, completed: [] });
    localStorage.setItem(JARS_STORAGE_KEY, raw);

    render(<Home />);

    for (const { name, status } of cases) {
      const card = screen.getByRole("link", { name: `Open ${name}` });
      const goal = within(card).getByText(/^Hedefe /);
      expect(goal).toBeVisible();
      expect(goal).toHaveTextContent(status);
      expect(card).toHaveAccessibleDescription(status);
    }
    expect(screen.queryByText("✓ Complete")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Trophy Shelf" })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(localStorage.getItem(JARS_STORAGE_KEY)).toBe(raw);
  });

  it("renders kept jars with a complete ribbon and poured jars on the trophy shelf", async () => {
    localStorage.setItem(
      JARS_STORAGE_KEY,
      JSON.stringify({
        jars: [
          {
            id: "jar-1",
            name: "Daily reading",
            target: 3,
            color: "mint",
            marbles: ["2026-06-08", "2026-06-09"],
            createdAt: "2026-06-01T12:00:00.000Z",
            completedAt: "2026-06-09T12:00:00.000Z",
          },
        ],
        completed: [
          {
            id: "jar-2",
            name: "Morning walk",
            target: 2,
            color: "coral",
            marbles: Array.from({ length: 2 }, (_, index) => `w-${index}`),
            createdAt: "2026-06-01T12:00:00.000Z",
            completedAt: "2026-06-09T12:00:00.000Z",
          },
        ],
      }),
    );

    render(<Home />);

    expect(
      await screen.findByRole("heading", { name: "Your jars" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Trophy Shelf" }),
    ).toBeInTheDocument();
    const kept = screen.getByRole("link", { name: "Open Daily reading" });
    const shelf = screen.getByRole("link", { name: "Open Morning walk" });
    expect(kept).toHaveAttribute("href", "/jar?id=jar-1");
    expect(shelf).toHaveAttribute("href", "/jar?id=jar-2");
    for (const card of [kept, shelf]) {
      expect(within(card).getByText("Hedefe ulaşıldı")).toBeVisible();
      expect(within(card).getByText("✓ Complete")).toBeVisible();
    }
  });
});

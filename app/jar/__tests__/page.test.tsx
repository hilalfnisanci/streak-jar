import { act, fireEvent, render, screen, within } from "@testing-library/react";

import { setJarReminder, setReminderTime } from "../../../lib/reminders";
import {
  deleteJar,
  type Jar,
  type JarStorage,
  JARS_STORAGE_KEY,
} from "../../../lib/storage";
import * as streak from "../../../lib/streak";
import JarDetailPage from "../page";

const replace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
}));

const deletionTarget: Jar = {
  id: "jar-1",
  name: "Daily reading",
  target: 1,
  color: "mint",
  marbles: [],
  createdAt: "2026-06-01T12:00:00.000Z",
};
const activeSibling = { ...deletionTarget, id: "active-sibling", name: "Stretch" };
const trophySibling = {
  ...deletionTarget,
  id: "trophy-sibling",
  name: "Walk",
  marbles: ["2026-06-08"],
  completedAt: "2026-06-08T12:00:00.000Z",
};

function seedStorage(jars: Jar[], completed: Jar[] = []) {
  localStorage.setItem(
    JARS_STORAGE_KEY,
    JSON.stringify({
      jars,
      completed,
    }),
  );
}

function seedLegacyJars(jars: Jar[]) {
  localStorage.setItem(JARS_STORAGE_KEY, JSON.stringify(jars));
}

function getStoredStorage() {
  return JSON.parse(
    localStorage.getItem(JARS_STORAGE_KEY) ?? '{"jars":[],"completed":[]}',
  ) as JarStorage;
}

function advanceToCelebration() {
  act(() => {
    vi.advanceTimersByTime(650);
  });
}

function setJarQuery(id: string) {
  window.history.replaceState({}, "", `/jar?id=${id}`);
}

describe("JarDetailPage", () => {
  beforeEach(() => {
    localStorage.clear();
    replace.mockReset();
    setJarQuery("jar-1");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-09T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("focuses today's action from a reminder and saves the marble", () => {
    seedStorage([
      {
        id: "jar-1",
        name: "Daily reading",
        target: 5,
        color: "mint",
        marbles: [
          { date: "2026-06-07", at: "2026-06-07T12:00:00.000Z" },
          { date: "2026-06-08", at: "2026-06-08T12:00:00.000Z" },
        ],
        createdAt: "2026-06-01T12:00:00.000Z",
      },
    ]);
    const serviceWorker = new EventTarget();
    vi.stubGlobal("navigator", { serviceWorker });
    window.history.replaceState(
      { from: "notification" },
      "",
      "/jar?id=jar-1#reminder",
    );

    render(<JarDetailPage />);

    expect(screen.getByText("2 / 5 marbles")).toBeInTheDocument();
    const addButton = screen.getByRole("button", { name: "Add today's marble" });
    expect(addButton).toHaveFocus();
    expect(window.location.search).toBe("?id=jar-1");
    expect(window.location.hash).toBe("");
    expect(window.history.state).toEqual({ from: "notification" });
    addButton.blur();
    const reply = vi.fn();
    serviceWorker.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "match-jar-reminder", jarId: "jar-1", pathname: "/jar" },
        ports: [{ postMessage: reply } as unknown as MessagePort],
      }),
    );
    expect(reply).toHaveBeenCalledWith(true);
    act(() => {
      serviceWorker.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "focus-jar-reminder", jarId: "jar-1" },
        }),
      );
    });
    expect(addButton).toHaveFocus();
    fireEvent.click(addButton);

    expect(
      screen.getByRole("button", { name: "Done for today ✓" }),
    ).toBeDisabled();
    expect(screen.getByText("3 / 5 marbles")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Daily reading jar is 60% full" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Keep going")).not.toBeInTheDocument();
    expect(getStoredStorage()).toEqual({
      jars: [
        {
          id: "jar-1",
          name: "Daily reading",
          target: 5,
          color: "mint",
          marbles: [
            { date: "2026-06-07", at: "2026-06-07T12:00:00.000Z" },
            { date: "2026-06-08", at: "2026-06-08T12:00:00.000Z" },
            { date: "2026-06-09", at: "2026-06-09T12:00:00.000Z" },
          ],
          createdAt: "2026-06-01T12:00:00.000Z",
        },
      ],
      completed: [],
    });
  });

  it("changes only this jar’s reminder and keeps the shared time and another jar's opt-in", async () => {
    const jar: Jar = {
      id: "jar-1",
      name: "Daily reading",
      target: 5,
      color: "mint",
      marbles: [],
      createdAt: "2026-06-01T12:00:00.000Z",
    };
    seedStorage([jar, { ...jar, id: "jar-2", name: "Morning walk" }]);
    const notification = {
      permission: "granted",
      requestPermission: vi.fn(),
    };
    vi.stubGlobal("Notification", notification);
    vi.stubGlobal("navigator", {
      serviceWorker: Object.assign(new EventTarget(), { register: vi.fn() }),
      locks: { request: async (_name: string, callback: () => unknown) => callback() },
    });

    await setJarReminder("jar-2", true);
    const page = render(<JarDetailPage />);
    const reminder = screen.getByRole("switch", { name: "Daily reminder" });
    expect(reminder).toHaveAttribute("aria-checked", "false");
    await act(async () => {
      fireEvent.click(reminder);
    });
    expect(reminder).toHaveAttribute("aria-checked", "true");
    expect(notification.requestPermission).not.toHaveBeenCalled();

    await act(async () => {
      await setReminderTime("21:15");
    });
    expect(reminder).toHaveAccessibleDescription(/21:15/);
    fireEvent.click(screen.getByRole("button", { name: "Add today's marble" }));
    expect(reminder).toHaveAccessibleDescription(/no reminder tonight/);
    await act(async () => {
      fireEvent.click(reminder);
    });
    expect(reminder).toHaveAttribute("aria-checked", "false");
    expect(reminder).toHaveAccessibleDescription(/21:15/);

    page.unmount();
    setJarQuery("jar-2");
    render(<JarDetailPage />);
    expect(screen.getByRole("heading", { name: "Morning walk" })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Daily reminder" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("disables the add button when today's marble already exists", () => {
    seedStorage([
      {
        id: "jar-1",
        name: "Morning walk",
        target: 10,
        color: "coral",
        marbles: [
          { date: "2026-06-07", at: "2026-06-07T12:00:00.000Z" },
          { date: "2026-06-08", at: "2026-06-08T12:00:00.000Z" },
          { date: "2026-06-09", at: "2026-06-09T12:00:00.000Z" },
        ],
        createdAt: "2026-06-01T12:00:00.000Z",
      },
    ]);

    render(<JarDetailPage />);

    const button = screen.getByRole("button", {
      name: "Done for today ✓",
    });

    expect(button).toBeDisabled();
    expect(screen.getByText("3 days in a row 🔥")).toBeInTheDocument();
    expect(screen.queryByText("Keep going")).not.toBeInTheDocument();

    fireEvent.click(button);

    expect(getStoredStorage().jars[0].marbles).toHaveLength(3);
  });

  it.each([
    [1, 9, 0],
    [23, 23, 30],
  ])(
    "stores one marble per local day starting at %s:00",
    (hour, laterHour, laterMinute) => {
      const addedAt = new Date(2026, 5, 9, hour);
      vi.setSystemTime(addedAt);
      seedStorage([
        {
          id: "jar-1",
          name: "Daily reading",
          target: 5,
          color: "mint",
          marbles: [],
          createdAt: "2026-06-01T12:00:00.000Z",
        },
      ]);

      const view = render(<JarDetailPage />);
      expect(
        screen.getByRole("img", { name: "2026-06-09: not added yet" }),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Add today's marble" }));

      expect(getStoredStorage().jars[0].marbles).toEqual([
        { date: "2026-06-09", at: addedAt.toISOString() },
      ]);
      expect(
        screen.getByRole("img", { name: "2026-06-09: marble added" }),
      ).toBeInTheDocument();

      view.unmount();
      vi.setSystemTime(new Date(2026, 5, 9, laterHour, laterMinute));
      const laterView = render(<JarDetailPage />);
      const doneButton = screen.getByRole("button", { name: "Done for today ✓" });
      expect(doneButton).toBeDisabled();
      fireEvent.click(doneButton);
      expect(getStoredStorage().jars[0].marbles).toHaveLength(1);

      laterView.unmount();
      vi.setSystemTime(new Date(2026, 5, 10, 0, 1));
      render(<JarDetailPage />);
      fireEvent.click(screen.getByRole("button", { name: "Add today's marble" }));
      expect(getStoredStorage().jars[0].marbles).toEqual([
        { date: "2026-06-09", at: addedAt.toISOString() },
        { date: "2026-06-10", at: new Date().toISOString() },
      ]);
    },
  );

  it("adds at local 01:00 even if yesterday is done and displays the local streak", () => {
    vi.setSystemTime(new Date(2026, 5, 9, 1));
    seedStorage([
      {
        id: "jar-1",
        name: "Daily reading",
        target: 5,
        color: "mint",
        marbles: [
          "2026-06-07",
          { date: "2026-06-08", at: "2026-06-08T12:00:00.000Z" },
        ],
        createdAt: "2026-06-01T12:00:00.000Z",
      },
    ]);
    render(<JarDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Add today's marble" }));

    expect(screen.getByText("3 days in a row 🔥")).toBeInTheDocument();
    expect(getStoredStorage().jars[0].marbles).toHaveLength(3);
  });

  it("uses the local day at click time when the page was opened before midnight", () => {
    vi.setSystemTime(new Date(2026, 5, 9, 23, 59));
    seedStorage([
      {
        id: "jar-1",
        name: "Daily reading",
        target: 5,
        color: "mint",
        marbles: ["2026-06-08"],
        createdAt: "2026-06-01T12:00:00.000Z",
      },
    ]);
    render(<JarDetailPage />);

    vi.setSystemTime(new Date(2026, 5, 10, 0, 1));
    fireEvent.click(screen.getByRole("button", { name: "Add today's marble" }));

    expect(getStoredStorage().jars[0].marbles).toEqual([
      "2026-06-08",
      { date: "2026-06-10", at: new Date().toISOString() },
    ]);
    expect(
      screen.getByRole("button", { name: "Done for today ✓" }),
    ).toBeDisabled();
  });

  it.each([
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["non-integer", 3.5],
  ])(
    "hides the streak badge when the computed streak is %s",
    (_, streakCount) => {
      vi.spyOn(streak, "computeStreak").mockReturnValue(streakCount);
      seedStorage([
        {
          id: "jar-1",
          name: "Morning walk",
          target: 10,
          color: "coral",
          marbles: [
            { date: "2026-06-07", at: "2026-06-07T12:00:00.000Z" },
            { date: "2026-06-08", at: "2026-06-08T12:00:00.000Z" },
            { date: "2026-06-09", at: "2026-06-09T12:00:00.000Z" },
          ],
          createdAt: "2026-06-01T12:00:00.000Z",
        },
      ]);

      render(<JarDetailPage />);

      expect(
        screen.queryByText(`${streakCount} days in a row 🔥`),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/days in a row/)).not.toBeInTheDocument();
    },
  );

  it("renders the last 14 days with filled, missed, and today-pending states", () => {
    seedStorage([
      {
        id: "jar-1",
        name: "Water plants",
        target: 14,
        color: "sage",
        marbles: [
          { date: "2026-05-27", at: "2026-05-27T12:00:00.000Z" },
          { date: "2026-06-02", at: "2026-06-02T12:00:00.000Z" },
          { date: "2026-06-08", at: "2026-06-08T12:00:00.000Z" },
        ],
        createdAt: "2026-05-01T12:00:00.000Z",
      },
    ]);

    render(<JarDetailPage />);

    expect(
      screen.getByRole("heading", { name: "Last 14 days" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("•")).toHaveLength(3);
    expect(screen.getAllByText("○")).toHaveLength(10);
    expect(screen.getByText("?")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "2026-05-27: marble added" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "2026-06-01: missed" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "2026-06-09: not added yet" }),
    ).toBeInTheDocument();
  });

  it("renders a 404 state when the jar id is not stored", () => {
    setJarQuery("missing-jar");
    seedStorage([
      {
        id: "jar-1",
        name: "Daily reading",
        target: 5,
        color: "mint",
        marbles: [],
        createdAt: "2026-06-01T12:00:00.000Z",
      },
    ]);

    render(<JarDetailPage />);

    expect(
      screen.getByRole("heading", { name: "Jar not found" }),
    ).toBeInTheDocument();
    expect(screen.getByText("404")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to jars" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("opens the celebration when the exact target-crossing marble lands", () => {
    seedStorage([
      {
        id: "jar-1",
        name: "Daily reading",
        target: 3,
        color: "mint",
        marbles: [
          { date: "2026-06-07", at: "2026-06-07T12:00:00.000Z" },
          { date: "2026-06-08", at: "2026-06-08T12:00:00.000Z" },
        ],
        createdAt: "2026-06-01T12:00:00.000Z",
      },
    ]);

    render(<JarDetailPage />);

    fireEvent.click(
      screen.getByRole("button", { name: "Add today's marble" }),
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    advanceToCelebration();

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: "You finished your Daily reading jar! 🎉",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("3 marbles, all stacked. That's the whole jar."),
    ).toBeInTheDocument();

    const [storedJar] = getStoredStorage().jars;

    expect(storedJar.marbles).toHaveLength(3);
    expect(storedJar).not.toHaveProperty("completedAt");
  });

  it.each(["pending", "queued"] as const)(
    "keeps delete confirmation focused with a %s celebration and cancels without writing",
    (celebration) => {
      seedStorage([deletionTarget]);
      render(<JarDetailPage />);

      fireEvent.click(screen.getByRole("button", { name: "Add today's marble" }));
      const before = localStorage.getItem(JARS_STORAGE_KEY);
      const deleteButton = screen.getByRole("button", { name: "Delete jar" });
      act(() => {
        if (celebration === "queued") {
          // Run the timer, but click Delete before React commits its update.
          vi.advanceTimersByTime(650);
        }
        fireEvent.click(deleteButton);
      });

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      const prompt = screen.getByRole("region", { name: "Delete this jar?" });
      const cancelButton = within(prompt).getByRole("button", { name: "Cancel" });
      const finishButton = screen.getByRole("button", { name: "Finish this jar" });
      expect(cancelButton).toHaveFocus();
      expect(finishButton).toBeDisabled();

      fireEvent.click(finishButton);
      advanceToCelebration();

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(cancelButton).toHaveFocus();
      fireEvent.click(cancelButton);
      expect(prompt).not.toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(deleteButton).toHaveFocus();
      expect(localStorage.getItem(JARS_STORAGE_KEY)).toBe(before);
      expect(replace).not.toHaveBeenCalled();

      expect(finishButton).toBeEnabled();
      fireEvent.click(finishButton);
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    },
  );

  it.each(["active", "trophy shelf"] as const)(
    "persists deletion from %s storage before routing home",
    (list) => {
      const trophyTarget = {
        ...trophySibling,
        id: deletionTarget.id,
        name: deletionTarget.name,
      };
      seedStorage(
        list === "active" ? [deletionTarget, activeSibling] : [activeSibling],
        list === "trophy shelf" ? [trophySibling, trophyTarget] : [trophySibling],
      );
      let storageAtNavigation: JarStorage | undefined;
      replace.mockImplementation(() => {
        storageAtNavigation = getStoredStorage();
      });
      render(<JarDetailPage />);

      fireEvent.click(screen.getByRole("button", { name: "Delete jar" }));
      fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));

      expect(replace).toHaveBeenCalledExactlyOnceWith("/");
      expect(storageAtNavigation).toEqual({
        jars: [activeSibling],
        completed: [trophySibling],
      });
    },
  );

  it("keeps a failed deletion open for retry without navigating or changing storage", () => {
    seedStorage([deletionTarget]);
    const before = localStorage.getItem(JARS_STORAGE_KEY);
    render(<JarDetailPage />);
    fireEvent.click(screen.getByRole("button", { name: "Delete jar" }));
    const confirmButton = screen.getByRole("button", { name: "Confirm delete" });
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage blocked", "QuotaExceededError");
    });

    fireEvent.click(confirmButton);

    expect(screen.getByRole("alert")).toHaveTextContent("Could not delete this jar");
    expect(confirmButton).toBeEnabled();
    expect(localStorage.getItem(JARS_STORAGE_KEY)).toBe(before);
    expect(replace).not.toHaveBeenCalled();

    write.mockRestore();
    fireEvent.click(confirmButton);
    expect(getStoredStorage()).toEqual({ jars: [], completed: [] });
    expect(replace).toHaveBeenCalledExactlyOnceWith("/");
  });

  it.each(["adding a marble", "pouring into the trophy shelf"] as const)(
    "does not write a jar deleted after rendering when %s",
    (action) => {
      seedStorage([deletionTarget, activeSibling], [trophySibling]);
      render(<JarDetailPage />);
      const addButton = screen.getByRole("button", { name: "Add today's marble" });
      if (action === "pouring into the trophy shelf") {
        fireEvent.click(addButton);
        advanceToCelebration();
      }
      const actionButton =
        action === "adding a marble"
          ? addButton
          : screen.getByRole("button", { name: "Pour into trophy shelf" });
      deleteJar(deletionTarget.id);
      const before = localStorage.getItem(JARS_STORAGE_KEY);
      const write = vi.spyOn(Storage.prototype, "setItem");

      fireEvent.click(actionButton);
      advanceToCelebration();

      expect(screen.getByRole("heading", { name: "Jar not found" })).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(write).not.toHaveBeenCalled();
      expect(localStorage.getItem(JARS_STORAGE_KEY)).toBe(before);
    },
  );

  it("dismisses the celebration without completing the jar", () => {
    seedStorage([
      {
        id: "jar-1",
        name: "Daily reading",
        target: 1,
        color: "mint",
        marbles: [],
        createdAt: "2026-06-01T12:00:00.000Z",
      },
    ]);

    render(<JarDetailPage />);

    fireEvent.click(
      screen.getByRole("button", { name: "Add today's marble" }),
    );
    advanceToCelebration();
    fireEvent.click(screen.getByRole("button", { name: "Close celebration" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Jar full")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Finish this jar" }),
    ).toBeInTheDocument();
    expect(getStoredStorage().jars[0]).not.toHaveProperty("completedAt");
    expect(getStoredStorage().completed).toEqual([]);
  });

  it("pours a completed jar into the trophy shelf", () => {
    seedStorage([
      {
        id: "jar-1",
        name: "Daily reading",
        target: 1,
        color: "mint",
        marbles: [],
        createdAt: "2026-06-01T12:00:00.000Z",
      },
    ]);

    render(<JarDetailPage />);

    fireEvent.click(
      screen.getByRole("button", { name: "Add today's marble" }),
    );
    advanceToCelebration();
    fireEvent.click(
      screen.getByRole("button", { name: "Pour into trophy shelf" }),
    );

    const storage = getStoredStorage();

    expect(storage.jars).toEqual([]);
    expect(storage.completed).toEqual([
      {
        id: "jar-1",
        name: "Daily reading",
        target: 1,
        color: "mint",
        marbles: [
          { date: "2026-06-09", at: "2026-06-09T12:00:00.000Z" },
        ],
        createdAt: "2026-06-01T12:00:00.000Z",
        completedAt: "2026-06-09T12:00:00.650Z",
      },
    ]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("✓ Complete")).toBeInTheDocument();
  });

  it("keeps a completed jar on the dashboard", () => {
    seedStorage([
      {
        id: "jar-1",
        name: "Daily reading",
        target: 1,
        color: "mint",
        marbles: [],
        createdAt: "2026-06-01T12:00:00.000Z",
      },
    ]);

    render(<JarDetailPage />);

    fireEvent.click(
      screen.getByRole("button", { name: "Add today's marble" }),
    );
    advanceToCelebration();
    fireEvent.click(screen.getByRole("button", { name: "Keep on display" }));

    const storage = getStoredStorage();

    expect(storage.completed).toEqual([]);
    expect(storage.jars).toEqual([
      {
        id: "jar-1",
        name: "Daily reading",
        target: 1,
        color: "mint",
        marbles: [
          { date: "2026-06-09", at: "2026-06-09T12:00:00.000Z" },
        ],
        createdAt: "2026-06-01T12:00:00.000Z",
        completedAt: "2026-06-09T12:00:00.650Z",
      },
    ]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("✓ Complete")).toBeInTheDocument();
  });

  it("shows completed jars without auto-opening the celebration on mount", () => {
    seedStorage([
      {
        id: "jar-1",
        name: "Daily reading",
        target: 3,
        color: "mint",
        marbles: [
          { date: "2026-06-07", at: "2026-06-07T12:00:00.000Z" },
          { date: "2026-06-08", at: "2026-06-08T12:00:00.000Z" },
          { date: "2026-06-09", at: "2026-06-09T12:00:00.000Z" },
        ],
        createdAt: "2026-06-01T12:00:00.000Z",
        completedAt: "2026-06-09T12:00:00.000Z",
      },
    ]);

    render(<JarDetailPage />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("✓ Complete")).toBeInTheDocument();
    expect(screen.getByText("Complete")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Add today's marble" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Daily reminder" })).not.toBeInTheDocument();
  });

  it("loads poured completed jars from the trophy shelf", () => {
    seedStorage(
      [],
      [
        {
          id: "jar-1",
          name: "Daily reading",
          target: 3,
          color: "mint",
          marbles: [
            { date: "2026-06-07", at: "2026-06-07T12:00:00.000Z" },
            { date: "2026-06-08", at: "2026-06-08T12:00:00.000Z" },
            { date: "2026-06-09", at: "2026-06-09T12:00:00.000Z" },
          ],
          createdAt: "2026-06-01T12:00:00.000Z",
          completedAt: "2026-06-09T12:00:00.000Z",
        },
      ],
    );

    render(<JarDetailPage />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Daily reading" }),
    ).toBeInTheDocument();
    expect(screen.getByText("✓ Complete")).toBeInTheDocument();
  });

  it("keeps legacy jars without completedAt in the in-progress flow", () => {
    seedLegacyJars([
      {
        id: "jar-1",
        name: "Daily reading",
        target: 4,
        color: "mint",
        marbles: [
          { date: "2026-06-06", at: "2026-06-06T12:00:00.000Z" },
          { date: "2026-06-07", at: "2026-06-07T12:00:00.000Z" },
          { date: "2026-06-08", at: "2026-06-08T12:00:00.000Z" },
        ],
        createdAt: "2026-06-01T12:00:00.000Z",
      },
    ]);

    render(<JarDetailPage />);

    expect(
      screen.getByRole("button", { name: "Add today's marble" }),
    ).toBeEnabled();
    expect(screen.queryByText("✓ Complete")).not.toBeInTheDocument();
  });
});

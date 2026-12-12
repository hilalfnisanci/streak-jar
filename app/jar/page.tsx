"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { CelebrationModal } from "../components/celebration-modal";
import { getJarFillPercent, Jar as JarVisual } from "../components/jar";
import { Badge, Button, buttonClasses, Card, cardClasses } from "../components/ui";
import { cn } from "../../lib/cn";
import { getJarColor } from "../../lib/jar-colors";
import { getLocalDateKey } from "../../lib/local-date";
import {
  findJarById,
  type JarLookup,
  updateJarStorage,
} from "../../lib/storage";
import { computeStreak, getMarbleDateSet } from "../../lib/streak";
import { DailyReminder } from "./daily-reminder";

const CELEBRATION_DELAY_MS = 650;

function shiftDate(date: string, offsetDays: number) {
  const shiftedDate = new Date(`${date}T00:00:00.000Z`);
  shiftedDate.setUTCDate(shiftedDate.getUTCDate() + offsetDays);

  return shiftedDate.toISOString().slice(0, 10);
}

function getLastFourteenDays(today: string) {
  return Array.from({ length: 14 }, (_, index) => shiftDate(today, index - 13));
}

function readJarIdFromLocation() {
  if (typeof window === "undefined") {
    return "";
  }

  return new URLSearchParams(window.location.search).get("id") ?? "";
}

function UnavailableJar({ unreadable }: { unreadable: boolean }) {
  return (
    <section className="mx-auto flex min-h-[calc(100vh-88px)] w-full max-w-3xl flex-col items-center justify-center px-5 pb-16 text-center">
      {!unreadable && (
        <p className="text-sm font-semibold uppercase tracking-wide text-soft-ink">
          404
        </p>
      )}
      <h1 className="mt-3 font-heading text-4xl font-semibold leading-tight text-ink">
        {unreadable ? "Bu kavanoz okunamadı" : "Jar not found"}
      </h1>
      {!unreadable && (
        <p className="mt-4 max-w-md text-base leading-7 text-soft-ink">
          This jar is not saved in this browser.
        </p>
      )}
      <Link
        className={cn("mt-8", buttonClasses())}
        href="/"
      >
        Back to jars
      </Link>
    </section>
  );
}

function HistoryGrid({
  marbleDates,
  today,
  color,
}: {
  marbleDates: Set<string>;
  today: string;
  color: string;
}) {
  const colorStyles = getJarColor(color);
  const days = getLastFourteenDays(today);

  return (
    <section className="mt-10 border-t border-line pt-7">
      <h2 className="font-heading text-2xl font-semibold text-ink">
        Last 14 days
      </h2>
      <div className="mt-4 grid grid-cols-7 gap-3 md:grid-cols-[repeat(14,2.75rem)]">
        {days.map((date) => {
          const hasMarble = marbleDates.has(date);
          const isToday = date === today;
          const symbol = hasMarble ? "•" : isToday ? "?" : "○";
          const label = hasMarble
            ? `${date}: marble added`
            : isToday
              ? `${date}: not added yet`
              : `${date}: missed`;

          return (
            <span
              aria-label={label}
              className={`flex h-11 w-11 items-center justify-center rounded-full border text-xl font-semibold shadow-sm ${
                hasMarble
                  ? `${colorStyles.solid} border-transparent text-white`
                  : "border-line bg-white text-soft-ink"
              }`}
              key={date}
              role="img"
              title={date}
            >
              {symbol}
            </span>
          );
        })}
      </div>
    </section>
  );
}

export default function JarDetailPage() {
  const [jarId, setJarId] = useState("");
  const [lookup, setLookup] = useState<JarLookup | null>(null);
  const jar = lookup?.status === "found" ? lookup.jar : null;
  const [isCelebrating, setIsCelebrating] = useState(false);
  const [shouldFocusReminder, setShouldFocusReminder] = useState(false);
  const celebrationTimerRef = useRef<number | null>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const today = getLocalDateKey(new Date());

  const clearCelebration = useCallback(() => {
    if (celebrationTimerRef.current !== null) {
      window.clearTimeout(celebrationTimerRef.current);
      celebrationTimerRef.current = null;
    }
    setIsCelebrating(false);
  }, []);

  useEffect(() => {
    const currentJarId = readJarIdFromLocation();
    const loadCurrentJar = () => {
      const latest = findJarById(currentJarId);
      setLookup(latest);
      if (
        latest.status !== "found" ||
        latest.shelf !== "jars" ||
        latest.jar.completedAt ||
        latest.jar.marbles.length < latest.jar.target
      ) {
        clearCelebration();
      }
    };

    setJarId(currentJarId);
    loadCurrentJar();

    const focusReminder = () => {
      // A notification may outlive a marble added (or a jar completed) in another tab.
      loadCurrentJar();
      setShouldFocusReminder(true);
    };
    const consumeReminderHash = () => {
      if (
        window.location.hash !== "#reminder" ||
        readJarIdFromLocation() !== currentJarId
      ) {
        return false;
      }

      const { pathname, search } = window.location;
      window.history.replaceState(window.history.state, "", pathname + search);
      return true;
    };
    const handleReminderHash = () => {
      if (consumeReminderHash()) {
        focusReminder();
      }
    };
    const handleReminderMessage = ({ data, ports }: MessageEvent) => {
      if (data?.jarId !== currentJarId || readJarIdFromLocation() !== currentJarId) {
        return;
      }

      if (
        data.type === "match-jar-reminder" &&
        data.pathname === window.location.pathname &&
        new URLSearchParams(window.location.search).size === 1
      ) {
        ports[0]?.postMessage(true);
      } else if (data.type === "focus-jar-reminder") {
        focusReminder();
      }
    };

    if (consumeReminderHash()) {
      setShouldFocusReminder(true);
    }
    const worker = navigator.serviceWorker;
    worker?.addEventListener("message", handleReminderMessage);
    window.addEventListener("hashchange", handleReminderHash);
    return () => {
      worker?.removeEventListener("message", handleReminderMessage);
      window.removeEventListener("hashchange", handleReminderHash);
    };
  }, [clearCelebration]);

  useEffect(() => {
    if (!shouldFocusReminder) {
      return;
    }

    if (!isCelebrating) {
      const addButton = addButtonRef.current;
      (addButton && !addButton.disabled ? addButton : headingRef.current)?.focus();
    }
    setShouldFocusReminder(false);
  }, [isCelebrating, shouldFocusReminder]);

  useEffect(() => {
    return () => {
      if (celebrationTimerRef.current) {
        window.clearTimeout(celebrationTimerRef.current);
      }
    };
  }, []);

  const marbleDates = useMemo(
    () => getMarbleDateSet(jar?.marbles ?? []),
    [jar?.marbles],
  );
  const isDoneToday = marbleDates.has(today);
  const streakCount = computeStreak(jar?.marbles ?? []);
  const shouldShowStreakBadge =
    Number.isFinite(streakCount) &&
    Number.isInteger(streakCount) &&
    streakCount >= 3;

  const refreshStaleAction = () => {
    setLookup(findJarById(jarId));
    clearCelebration();
  };

  const handleAddToday = () => {
    const now = new Date();
    const date = getLocalDateKey(now);
    const updated = updateJarStorage((storage) => {
      const current = storage.jars.find((candidate) => candidate.id === jarId);
      if (
        !current ||
        current.completedAt ||
        current.marbles.length >= current.target ||
        getMarbleDateSet(current.marbles).has(date)
      ) {
        return { result: null };
      }

      const next = {
        ...current,
        marbles: [...current.marbles, { date, at: now.toISOString() }],
      };
      return {
        storage: {
          ...storage,
          jars: storage.jars.map((candidate) => candidate === current ? next : candidate),
        },
        result: next,
      };
    });

    if (!updated) {
      refreshStaleAction();
      return;
    }

    setLookup({ status: "found", jar: updated, shelf: "jars" });
    if (updated.marbles.length >= updated.target) {
      celebrationTimerRef.current = window.setTimeout(() => {
        setIsCelebrating(true);
        celebrationTimerRef.current = null;
      }, CELEBRATION_DELAY_MS);
    }
  };

  const completeJar = (destination: "display" | "trophy") => {
    const updated = updateJarStorage((storage) => {
      const current = storage.jars.find((candidate) => candidate.id === jarId);
      if (!current || current.completedAt || current.marbles.length < current.target) {
        return { result: null };
      }

      const next = { ...current, completedAt: new Date().toISOString() };
      const otherCompleted = storage.completed.filter((candidate) => candidate.id !== jarId);
      return {
        storage: destination === "display"
          ? {
              jars: storage.jars.map((candidate) => candidate === current ? next : candidate),
              completed: otherCompleted,
            }
          : {
              jars: storage.jars.filter((candidate) => candidate.id !== jarId),
              completed: [next, ...otherCompleted],
            },
        result: next,
      };
    });

    if (!updated) {
      refreshStaleAction();
      return;
    }

    setLookup({
      status: "found",
      jar: updated,
      shelf: destination === "display" ? "jars" : "completed",
    });
    clearCelebration();
  };

  if (!lookup) {
    return null;
  }

  if (lookup.status !== "found" || !jar) {
    return <UnavailableJar unreadable={lookup.status === "unreadable"} />;
  }

  const colorStyles = getJarColor(jar.color);
  const fillPercent = getJarFillPercent(jar.marbles.length, jar.target);
  const isCompleted = lookup.shelf === "completed" || Boolean(jar.completedAt);
  const isFull = jar.marbles.length >= jar.target;

  return (
    <section className="mx-auto min-h-[calc(100vh-88px)] w-full max-w-6xl px-5 pb-16 pt-6">
      <Link
        className={buttonClasses({ variant: "secondary", size: "sm" })}
        href="/"
      >
        Back
      </Link>

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] lg:items-center">
        <aside
          className={cardClasses(
            cn(colorStyles.border, colorStyles.tint, "px-5 py-8"),
          )}
        >
          <JarVisual
            color={jar.color}
            marbles={jar.marbles}
            name={jar.name}
            target={jar.target}
            variant="large"
          />
        </aside>

        <div>
          <h1
            className="font-heading text-4xl font-semibold leading-tight text-ink sm:text-5xl"
            ref={headingRef}
            tabIndex={-1}
          >
            {jar.name}
          </h1>
          {isCompleted ? (
            <Badge tone="success" className="mt-4 px-3 text-sm">
              ✓ Complete
            </Badge>
          ) : null}
          {shouldShowStreakBadge ? (
            <Badge tone="streak" className="mt-4 px-3 text-sm">
              {streakCount} days in a row 🔥
            </Badge>
          ) : null}
          <p className="mt-5 text-xl font-semibold text-ink">
            {jar.marbles.length} / {jar.target} marbles
          </p>
          <p className="mt-2 text-sm font-medium text-soft-ink">
            {fillPercent}% full
          </p>
          {isCompleted ? (
            <Card className="mt-8 bg-white/75 p-5">
              <p className="font-heading text-2xl font-semibold text-ink">
                Complete
              </p>
              <p className="mt-2 max-w-xl text-sm leading-6 text-soft-ink">
                This jar is finished and saved with its full stack of marbles.
              </p>
            </Card>
          ) : isFull ? (
            <Card className="mt-8 bg-white/75 p-5">
              <p className="font-heading text-2xl font-semibold text-ink">
                Jar full
              </p>
              <p className="mt-2 max-w-xl text-sm leading-6 text-soft-ink">
                Choose where this completed jar should live.
              </p>
              <Button
                className="mt-5"
                onClick={() => setIsCelebrating(true)}
              >
                Finish this jar
              </Button>
            </Card>
          ) : (
            <Button
              className="mt-8 w-full sm:w-auto"
              disabled={isDoneToday}
              onClick={handleAddToday}
              ref={addButtonRef}
              size="lg"
            >
              {isDoneToday ? "Done for today ✓" : "Add today's marble"}
            </Button>
          )}
          {isFull || isCompleted ? (
            <p className="mt-5 text-sm text-soft-ink">
              Reminders pause for full and completed jars.
            </p>
          ) : (
            <DailyReminder key={jar.id} jarId={jar.id} isDoneToday={isDoneToday} />
          )}
        </div>
      </div>

      <HistoryGrid marbleDates={marbleDates} today={today} color={jar.color} />
      <CelebrationModal
        jarName={jar.name}
        onClose={() => setIsCelebrating(false)}
        onKeepOnDisplay={() => completeJar("display")}
        onPourIntoTrophyShelf={() => completeJar("trophy")}
        open={isCelebrating}
        target={jar.target}
      />
    </section>
  );
}

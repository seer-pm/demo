import Button from "@/components/Form/Button";
import { MarketEventFormContent } from "@/components/admin/MarketEventForm";
import { MarketEventSuggestionsModalContent } from "@/components/admin/MarketEventSuggestionsModal";
import {
  type EventFormState,
  createEventFormForMarket,
  createEventFormFromSuggestion,
  marketEventToForm,
} from "@/components/admin/marketEventFormState";
import { useDeleteMarketEvent, useIsAdmin, useRecommendMarketEvents } from "@/hooks/admin/useAdminMarketEvents";
import { useIsConnectedAndSignedIn } from "@/hooks/useIsConnectedAndSignedIn";
import { useMarketEvents } from "@/hooks/useMarketEvents";
import { useModal } from "@/hooks/useModal";
import type {
  DisplayMarketEvent,
  KnownMarketEventDate,
  MarketEvent,
  MarketEventSuggestion,
  RecommendMarketEventsResponse,
} from "@/types/market-events";
import type { Market } from "@seer-pm/sdk";
import { MarketStatus, MarketTypes, getMarketStatus, getMarketType } from "@seer-pm/sdk";
import { formatInTimeZone } from "date-fns-tz";
import { type CSSProperties, useEffect, useMemo, useState } from "react";

const ACTIVE_EVENT_WINDOW_MS = 10 * 60 * 1000;

function isEventActive(eventAt: Date, nowMs: number): boolean {
  return Math.abs(eventAt.getTime() - nowMs) <= ACTIVE_EVENT_WINDOW_MS;
}

function getResolutionDescription(market: Market, questionIndex: number): string | null {
  const marketType = getMarketType(market);
  if (marketType === MarketTypes.MULTI_SCALAR || market.questions.length > 1) {
    return market.outcomes[questionIndex] ?? null;
  }

  return null;
}

function buildKnownDates(events: DisplayMarketEvent[]): KnownMarketEventDate[] {
  return events.map((event) => ({
    date: `${formatInTimeZone(event.eventAt, "UTC", "yyyy-MM-dd HH:mm:ss")} UTC`,
    title: event.title,
    ...(event.description ? { description: event.description } : {}),
  }));
}

function buildDisplayEvents(market: Market, dbEvents: MarketEvent[], nowMs: number): DisplayMarketEvent[] {
  const now = new Date(nowMs);
  const events: DisplayMarketEvent[] = dbEvents.map((event) => ({
    id: event.id,
    title: event.title,
    description: event.description,
    eventAt: new Date(event.event_at),
  }));

  market.questions.forEach((question, questionIndex) => {
    if (question.finalize_ts <= 0) {
      return;
    }

    const resolutionDate = new Date(question.finalize_ts * 1000);
    if (resolutionDate < now) {
      return;
    }

    events.push({
      id: `resolution-${question.id}`,
      title: "Reality.eth Resolution",
      description: getResolutionDescription(market, questionIndex),
      eventAt: resolutionDate,
      isResolution: true,
    });
  });

  return events.sort((a, b) => a.eventAt.getTime() - b.eventAt.getTime());
}

const DAY = 86400;

/** "14 Apr 2025"; an event set to the hour adds its UTC time, a stage (a block time) does not */
function formatDate(date: Date, withTime: boolean): string {
  const day = formatInTimeZone(date, "UTC", "d MMM yyyy");
  const midnight = date.getUTCHours() === 0 && date.getUTCMinutes() === 0;
  return !withTime || midnight ? day : `${day} · ${formatInTimeZone(date, "UTC", "HH:mm")} UTC`;
}

/** A Reality.eth timeout as the design writes it: "3d 12h" */
function formatDuration(seconds: number): string {
  const d = Math.floor(seconds / DAY);
  const h = Math.floor((seconds % DAY) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return [d && `${d}d`, h && `${h}h`, !d && m && `${m}m`].filter(Boolean).join(" ") || "0m";
}

type StopState = "reached" | "current" | "ahead" | "skipped";
type Stop = {
  key: string;
  name: string;
  at: Date | null;
  sub?: string;
  state: StopState;
  optional?: boolean;
  /** Where the stop sits in time, to place events between stops: a stage ahead without a date comes after
   * every dated event, since nothing has happened yet that would date it */
  sortAt: number;
  event?: DisplayMarketEvent;
};

const ORDER: Record<MarketStatus, number> = {
  [MarketStatus.NOT_OPEN]: 1,
  [MarketStatus.OPEN]: 2,
  [MarketStatus.ANSWER_NOT_FINAL]: 3,
  [MarketStatus.IN_DISPUTE]: 4,
  [MarketStatus.PENDING_EXECUTION]: 5,
  [MarketStatus.CLOSED]: 6,
};

/** The design's six stages of a market, from its own dates and status */
function lifeStops(market: Market): Stop[] {
  const status = getMarketStatus(market);
  const order = ORDER[status];
  const state = (reached: boolean, current: boolean): StopState =>
    current ? "current" : reached ? "reached" : "ahead";
  const created = market.blockTimestamp ? new Date(market.blockTimestamp * 1000) : null;
  const due = market.openingTs > 0 ? new Date(market.openingTs * 1000) : null;
  const finalizeTs = Math.max(0, ...market.questions.map((q) => q.finalize_ts));
  const answeredEnd = finalizeTs > 0 ? new Date(finalizeTs * 1000) : null;
  const timeout = market.questions[0]?.timeout ?? 0;
  const disputed = status === MarketStatus.IN_DISPUTE;
  const settled = order >= 5;
  const t0 = created?.getTime() ?? 0;
  const tDue = due?.getTime() ?? t0;
  const tEnd = order >= 3 && answeredEnd ? answeredEnd.getTime() : Number.POSITIVE_INFINITY;
  return [
    { key: "created", name: "Created", at: created, state: "reached", sortAt: t0 },
    {
      key: "trading",
      name: "Trading",
      at: null,
      sub: order === 1 ? "open now" : undefined,
      state: state(true, order === 1),
      sortAt: t0,
    },
    {
      key: "due",
      name: market.type === "Futarchy" ? "Trading closes" : "Answer due",
      at: due,
      state: state(order >= 2, order === 2),
      sortAt: tDue,
    },
    {
      key: "challenge",
      name: "Challenge window",
      at: order >= 3 ? answeredEnd : null,
      sub: timeout ? formatDuration(timeout) : undefined,
      state: state(order >= 3, order === 3),
      sortAt: tEnd,
    },
    {
      key: "kleros",
      name: "Kleros",
      at: null,
      sub: "only if challenged",
      optional: true,
      state: disputed ? "current" : status === MarketStatus.CLOSED ? "skipped" : "ahead",
      sortAt: tEnd,
    },
    {
      key: "resolved",
      name: status === MarketStatus.PENDING_EXECUTION ? "Final, not executed" : "Resolved",
      at: settled ? answeredEnd : null,
      state: state(settled, settled),
      sortAt: tEnd,
    },
  ];
}

/** The stages with the market's major events between them, by date; a stop keeps its place on a tie */
function withEvents(stops: Stop[], events: DisplayMarketEvent[], nowMs: number): Stop[] {
  const out = [...stops];
  for (const event of events) {
    const t = event.eventAt.getTime();
    let at = out.length;
    while (at > 0 && out[at - 1].sortAt > t) at--;
    out.splice(at, 0, {
      key: `event-${event.id}`,
      name: event.title,
      at: event.eventAt,
      sub: event.description ?? undefined,
      state: t <= nowMs ? "reached" : "ahead",
      sortAt: t,
      event,
    });
  }
  return out;
}

function LifeStop({
  stop,
  live,
  canManage,
  onEdit,
  onDelete,
}: {
  stop: Stop;
  live: boolean;
  canManage: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const when = stop.at
    ? formatDate(stop.at, !!stop.event)
    : stop.state === "skipped"
      ? "not needed"
      : stop.state === "reached"
        ? ""
        : "not yet";
  const label =
    stop.state === "current"
      ? ", current stage"
      : stop.state === "reached"
        ? ", done"
        : stop.state === "skipped"
          ? ", skipped"
          : ", ahead";
  return (
    <li
      className="if-life-stop"
      data-state={stop.state}
      data-optional={stop.optional || undefined}
      data-event={stop.event ? "" : undefined}
      data-live={live || undefined}
      aria-current={stop.state === "current" ? "step" : undefined}
    >
      <span className="if-life-dot" aria-hidden="true" />
      <span className="if-life-name">{stop.name}</span>
      <span className="if-life-when">{[when, stop.event ? undefined : stop.sub].filter(Boolean).join(" · ")}</span>
      {stop.event && stop.sub && <span className="if-life-when mk-life-desc">{stop.sub}</span>}
      <span className="ef-sr-only">{stop.event ? (live ? ", happening now" : label) : label}</span>
      {canManage && (
        <span className="mk-life-admin">
          <button type="button" onClick={onEdit}>
            Edit
          </button>
          <button type="button" className="is-danger" onClick={onDelete}>
            Delete
          </button>
        </span>
      )}
    </li>
  );
}

/**
 * The design's "Life of this market": its stages from creation to resolution, with the major events admins
 * add (an election day, an expected resolution date) placed between them by date. Admins add, edit and
 * delete events here, or ask for AI suggestions.
 */
export function MarketLife({ market }: { market: Market }) {
  const { data: dbEvents = [] } = useMarketEvents(market);
  const isSignedIn = useIsConnectedAndSignedIn();
  const { data: isAdmin } = useIsAdmin();
  const showAdminActions = isSignedIn && isAdmin === true;
  const {
    Modal: CreateEventModal,
    openModal: openCreateEventModal,
    closeModal: closeCreateEventModal,
  } = useModal("market-page-create-event-modal");
  const {
    Modal: EditEventModal,
    openModal: openEditEventModal,
    closeModal: closeEditEventModal,
  } = useModal("market-page-edit-event-modal");
  const {
    Modal: DeleteEventModal,
    openModal: openDeleteEventModal,
    closeModal: closeDeleteEventModal,
  } = useModal("market-page-delete-event-modal");
  const {
    Modal: SuggestionsModal,
    openModal: openSuggestionsModal,
    closeModal: closeSuggestionsModal,
  } = useModal("market-page-suggest-events-modal");
  const deleteEvent = useDeleteMarketEvent(closeDeleteEventModal);
  const recommendEvents = useRecommendMarketEvents();
  const [createFormInitial, setCreateFormInitial] = useState<EventFormState | null>(null);
  const [editFormInitial, setEditFormInitial] = useState<EventFormState | null>(null);
  const [deletingEvent, setDeletingEvent] = useState<MarketEvent | null>(null);
  const [suggestionResult, setSuggestionResult] = useState<RecommendMarketEventsResponse | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(interval);
  }, []);

  const events = useMemo(() => buildDisplayEvents(market, dbEvents, now), [market, dbEvents, now]);

  const openCreateEvent = () => {
    setCreateFormInitial(createEventFormForMarket(market));
    openCreateEventModal();
  };

  const openEditEvent = (eventId: string) => {
    const dbEvent = dbEvents.find((event) => event.id === eventId);
    if (!dbEvent) {
      return;
    }
    setEditFormInitial(marketEventToForm(dbEvent));
    openEditEventModal();
  };

  const openDeleteEvent = (eventId: string) => {
    const dbEvent = dbEvents.find((event) => event.id === eventId);
    if (!dbEvent) {
      return;
    }
    setDeletingEvent(dbEvent);
    openDeleteEventModal();
  };

  const closeSuggestions = () => {
    closeSuggestionsModal();
    setSuggestionResult(null);
    recommendEvents.reset();
  };

  const openSuggestEvents = () => {
    setSuggestionResult(null);
    recommendEvents.reset();
    openSuggestionsModal();
    recommendEvents.mutate(
      {
        marketQuestion: market.marketName,
        knownDates: buildKnownDates(events),
      },
      {
        onSuccess: (data) => setSuggestionResult(data),
      },
    );
  };

  const openCreateFromSuggestion = (suggestion: MarketEventSuggestion) => {
    closeSuggestions();
    setCreateFormInitial(createEventFormFromSuggestion(market, suggestion));
    openCreateEventModal();
  };

  // The Reality.eth resolution is the Challenge window stage already, so only the added events join the stages
  const stops = useMemo(
    () =>
      withEvents(
        lifeStops(market),
        events.filter((e) => !e.isResolution),
        now,
      ),
    [market, events, now],
  );
  const timeout = market.questions[0]?.timeout ?? 0;

  return (
    <>
      <CreateEventModal
        className="max-w-[560px]"
        title="Create Event"
        content={
          <MarketEventFormContent initial={createFormInitial} onClose={closeCreateEventModal} lockedMarket={market} />
        }
      />
      <EditEventModal
        className="max-w-[560px]"
        title="Edit Event"
        content={
          <MarketEventFormContent initial={editFormInitial} onClose={closeEditEventModal} lockedMarket={market} />
        }
      />
      <DeleteEventModal
        className="max-w-[440px]"
        title="Delete Event"
        content={
          deletingEvent && (
            <div className="space-y-4">
              <p>
                Delete <strong>{deletingEvent.title}</strong>?
              </p>
              <div className="flex justify-end gap-2">
                <Button text="Cancel" type="button" variant="secondary" onClick={closeDeleteEventModal} />
                <Button
                  text="Delete"
                  type="button"
                  variant="secondary"
                  disabled={deleteEvent.isPending}
                  onClick={() => deleteEvent.mutate(deletingEvent.id)}
                />
              </div>
            </div>
          )
        }
      />
      <SuggestionsModal
        className="max-w-[640px]"
        title="AI event suggestions"
        content={
          <MarketEventSuggestionsModalContent
            isLoading={recommendEvents.isPending}
            result={suggestionResult}
            errorMessage={recommendEvents.error?.message}
            onClose={closeSuggestions}
            onAddSuggestion={openCreateFromSuggestion}
          />
        }
      />
      <section className="mk-sec mk-life" aria-labelledby="mk-life-h">
        <div className="mk-sec-head">
          <h2 className="if-h2" id="mk-life-h">
            Life of this market
          </h2>
          <p className="mk-sec-note">
            {timeout > 0 && `Challenge window ${formatDuration(timeout)}. `}Kleros only if an answer is challenged.{" "}
            <a href="https://docs.seer.pm" target="_blank" rel="noopener noreferrer">
              How a market settles →
            </a>
          </p>
        </div>
        <ol className="if-life" aria-label="Life of this market" style={{ "--n": stops.length } as CSSProperties}>
          {stops.map((stop) => (
            <LifeStop
              key={stop.key}
              stop={stop}
              live={!!stop.event && isEventActive(stop.event.eventAt, now)}
              canManage={showAdminActions && !!stop.event}
              onEdit={() => stop.event && openEditEvent(stop.event.id)}
              onDelete={() => stop.event && openDeleteEvent(stop.event.id)}
            />
          ))}
        </ol>
        {showAdminActions && (
          <div className="mk-life-actions">
            <button type="button" className="ef-btn ef-btn--ghost ef-btn--sm" onClick={openCreateEvent}>
              Add event
            </button>
            <Button
              text="Get AI suggestions"
              type="button"
              size="small"
              variant="secondary"
              isLoading={recommendEvents.isPending}
              title="Use AI to find important future dates for this market"
              onClick={openSuggestEvents}
            />
          </div>
        )}
      </section>
    </>
  );
}

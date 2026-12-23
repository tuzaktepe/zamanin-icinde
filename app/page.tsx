"use client";

import { LocationAttribution } from "./LocationAttribution";

import { FormEvent, type ReactNode, createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AstroSections } from "./AstroSections";
import { PlanetMotif } from "./PlanetMotif";
import { naturalAstroTitle } from "./astro-presentation";
import { DEFAULT_ASTRO_SECTION_ORDER, type AstroSectionId } from "./preferences";
import { groupAstroEventFamilies, initialFamilyOccurrence, stepFamilyOccurrence, type AstroEventFamily } from "./astro-event-families";
import { ModalLayer } from "./ModalLayer";
import { CollectionRecovery, recoveryText } from "./CollectionRecovery";
import { browserWriteAccess, canAcceptReread, commitCollection, publishChecked, readCheckedCollection, type CollectionWriteError } from "./collection-write";
import { AstroCategory, AstroSnapshot, NextIngress, formatZodiacDegree, visibleAstroEvents } from "./astro";
import { getAstroHeavyData } from "./astro-worker-client";
import { COUNTER_LABELS, MONTHS, CounterDirection, addMonths, birthdayOccurrenceInRange, calendarDiff, calendarMonthRange, counterValues, currentBirthdayAge, daysInMonth, durationTotals, formatBirthdayDate, formatStoredDate, formatTurkishDate, formatTurkishDateTime, localDate, nextBirthday, relativeCalendarDiff, validateBirthdayDate } from "./date-utils";
import { RELIGIOUS_HOLIDAY_YEARS, holidayDateText, holidayDisplayName, holidayStart, holidaysForYear, holidaysInRange, upcomingHolidays } from "./holidays";
import { Birthday, DateRangeFilter, STORAGE_SCHEMA_VERSION, ThemeMode, TimeEntry, TimeGroup, TimeRecord, appendTimeEntryToGroup, type Collection, type CollectionSnapshot, type CollectionStatus, hydrateCollection, supportedSchema, isWritable, isStoredDate, convertTimeEntryToGroup, flattenTimeRecords, isTimeGroup, birthdayCollection, timeCollection, readDateRange, readTheme, sortTimeEntries, sortTimeRecords, writeStoredValue } from "./storage";
import { useAppClock } from "./use-app-clock";
import { moonPhaseGeometry } from "./moon-visual";
import { NativeBirthdayContact, isNativeAndroid, openNativeAppSettings, readNativeBirthdayContacts } from "./native-contacts";
import { BIRTHDAY_ZODIAC_SIGNS, BirthdayZodiacFilter, birthdayZodiacCounts, filterByBirthdayZodiac } from "./birthday-zodiac";
import { ContactSyncPreview, applyContactSync, buildContactSyncPreview, contactBirthdayValue, createContactBirthday } from "./contact-sync";
import { APP_PREFERENCES_KEY, DEFAULT_APP_PREFERENCES, NOTIFICATION_CATEGORIES, NotificationCategory, NotificationOffset, NotificationPreferences, TimedNotificationCategory, readAppPreferences } from "./preferences";
import { buildNotificationPlan } from "./notifications";
import { beginMasterChange, changeNotifications, currentNotifications, saveOtherPreferences, withNotificationSettings } from "./notification-source";
import { type DispatchNotification, cancelManagedNotifications, ensureLocalNotificationPermission, reconcileLocalNotifications } from "./native-notifications";
import { LiveSolarSystemCard } from "./planetarium/LiveSolarSystem";
import { calculatePlanetarySnapshot } from "./planetarium/astronomy-position-service";
import { buildDailySnapshot } from "./daily-snapshot";
import { TodayScreen } from "./TodayScreen";
import { listenForTodayWidgetOpen, updateTodayWidgets } from "./native-today-widget";
import { ShareSkySheet } from "./ShareSkySheet";
import { searchLocations, type LocationSearchResult } from "./location-search";
import { BirthdayDetailScreen, NatalChartIcon, NatalChartScreen } from "./natal/NatalScreens";
import { prepareBirthdayChange, reconcileBirthdayCaches } from "./birthday-cache";
import { filterBirthdaysByNatalReadiness, isNatalReady, type NatalReadinessFilter } from "./natal/readiness";
import { NatalSettingsPanel } from "./natal/NatalSettingsPanel";
import { calculateCurrentSkySnapshot, currentSkyMinuteKey, type CurrentSkySnapshot } from "./current-sky";
import { SkyLocationSettings } from "./sky/SkyLocationSettings";
import { BirthSkyScreen, VisualSkyPanel } from "./sky/SkyScreens";
import { detectVisualSkyEvents, todayVisualSkyEvent, type VisualSkyEvent } from "./sky/visual-sky-events";
import type { ObserverLocation } from "./sky/observer-location";

type AppTab = "today" | "times" | "birthdays" | "holidays" | "astro" | "settings";
type BirthdayView = { kind: "detail"; personId: string } | { kind: "natal" | "birth-sky"; personId: string; returnTo: "list" | "detail" } | null;
type Modal =
  | { kind: "time-choice" }
  | { kind: "time"; item?: TimeEntry; groupId?: string }
  | { kind: "group"; item?: TimeGroup }
  | { kind: "convert-time"; item: TimeEntry }
  | { kind: "birthday"; item?: Birthday }
  | { kind: "contacts"; mode: "import" | "sync" }
  | { kind: "delete"; itemType: "time" | "birthday" | "group"; id: string; groupId?: string }
  | null;

const DEFAULT_TIMES: TimeRecord[] = [
  { id: "sample-work", title: "İşe Başladığım Gün", date: "2020-01-15", time: "", example: true },
  { id: "sample-holiday", title: "Tatil", date: "2027-08-20", time: "", example: true },
  { id: "sample-project", title: "Proje Teslimi", date: "2026-09-30", time: "16:30", example: true },
];
const DEFAULT_BIRTHDAYS: Birthday[] = [];
const timesCollection = timeCollection(DEFAULT_TIMES);
const birthdaysCollection = birthdayCollection(DEFAULT_BIRTHDAYS);
function readCollections(signal: AbortSignal) {
  return Promise.all([
    readCheckedCollection(timesCollection.key, () => hydrateCollection(localStorage, timesCollection), signal),
    readCheckedCollection(birthdaysCollection.key, () => hydrateCollection(localStorage, birthdaysCollection), signal),
  ]);
}
const canRetryRead = (status: CollectionStatus) => status === "unreadable" || status === "unavailable";
const writeMessages: Record<CollectionWriteError, string> = {
  protected: "Kayıtların tamamı güvenle okunamadığı için değişiklik kaydedilmedi. Özgün veriler korundu.",
  invalid: "Değişiklik kayıpsız saklanamıyor. Lütfen alanları kontrol edin.",
  conflict: "Kayıtlar başka bir sekmede değişti. Güncel listeyi görmek için sayfayı yenileyin. Yenilerseniz kaydedilmemiş değişiklikleriniz silinir.",
  unavailable: "Bu ortamda güvenli yazma kilidi alınamadı. Tarayıcı veya WebView desteğini kontrol edin.",
  unverified: "Son kayıt doğrulanamadı. Ekrandaki liste eski olabilir. Taslağınızı saklayıp uygulamayı yeniden açın. Uygulama verilerini silmeyin.",
  failed: "İşlem tamamlanamadı. Depolama iznini ve boş alanı kontrol edip geri dönerek yeniden deneyin.",
};
const BIRTHDAY_CHART_FILTER_LABELS = {
  tr: { all: "Tümü", "with-chart": "Haritası Olanlar" },
  en: { all: "All", "with-chart": "With Birth Chart" },
} as const;

const NAV: { id: Exclude<AppTab, "settings">; label: string; icon: "today" | "clock" | "cake" | "sparkles" | "calendar" }[] = [
  { id: "today", label: "Bugün", icon: "today" },
  { id: "times", label: "Zamanlar", icon: "clock" },
  { id: "astro", label: "Astro", icon: "sparkles" },
  { id: "birthdays", label: "Doğum Günleri", icon: "cake" },
  { id: "holidays", label: "Resmî Tatiller", icon: "calendar" },
];

function NavIcon({ name }: { name: (typeof NAV)[number]["icon"] }) {
  const common = { viewBox: "0 0 24 24", width: 23, height: 23, fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (name === "today") return <svg {...common}><circle cx="12" cy="12" r="4.3" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" /></svg>;
  if (name === "clock") return <svg {...common}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5v5l3.3 2" /></svg>;
  if (name === "cake") return <svg {...common}><path d="M5 11h14v8H5z" /><path d="M5 15c1.6 1.2 3.1 1.2 4.7 0 1.6 1.2 3.1 1.2 4.7 0 1.5 1.2 3.1 1.2 4.6 0M8 11V8.5M12 11V7.5M16 11V8.5M8 6.5h.01M12 5.5h.01M16 6.5h.01" /></svg>;
  if (name === "sparkles") return <svg {...common}><path d="m12 3 1.25 3.75L17 8l-3.75 1.25L12 13l-1.25-3.75L7 8l3.75-1.25L12 3ZM18.5 13l.75 2.25L21.5 16l-2.25.75L18.5 19l-.75-2.25L15.5 16l2.25-.75L18.5 13ZM6 13.5l.85 2.65L9.5 17l-2.65.85L6 20.5l-.85-2.65L2.5 17l2.65-.85L6 13.5Z" /></svg>;
  if (name === "calendar") return <svg {...common}><rect x="4" y="5.5" width="16" height="14" rx="2" /><path d="M8 3.5v4M16 3.5v4M4 9.5h16m-11 4 2 2 4-4" /></svg>;
  return <svg {...common}><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 0 0-.08-1l2-1.55-2-3.4-2.45 1a7.5 7.5 0 0 0-1.75-1L14.35 3h-4.1l-.37 3.05a7.5 7.5 0 0 0-1.75 1l-2.45-1-2 3.4 2 1.55a7 7 0 0 0 0 2l-2 1.55 2 3.4 2.45-1a7.5 7.5 0 0 0 1.75 1l.37 3.05h4.1l.37-3.05a7.5 7.5 0 0 0 1.75-1l2.45 1 2-3.4-2-1.55c.05-.33.08-.66.08-1Z" /></svg>;
}

function uid() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
}

const CollectionWriting = createContext<{ writing: boolean; retry?: () => void }>({ writing: false });
const RETRY_WRITE = "Kontrol et ve tekrar dene";

export default function Home() {
  const [activeTab, setActiveTab] = useState<AppTab>("today");
  const now = useAppClock(activeTab !== "settings");
  const [timeState, setTimeState] = useState<CollectionSnapshot<TimeRecord>>({ raw: undefined, items: [], status: "unreadable" });
  const [birthdayState, setBirthdayState] = useState<CollectionSnapshot<Birthday>>({ raw: undefined, items: [], status: "unreadable" });
  const timeRecords = timeState.items;
  const birthdays = birthdayState.items;
  const [theme, setTheme] = useState<ThemeMode>("system");
  const [preferences, setPreferences] = useState(DEFAULT_APP_PREFERENCES);
  const lastPreferences = useRef<typeof preferences | undefined>(undefined);
  const lastDisplay = useRef<{ theme: ThemeMode; dateRange: DateRangeFilter; future: boolean } | null>(null);
  const [holidayYear, setHolidayYear] = useState(() => now.getFullYear());
  const [dateRange, setDateRange] = useState<DateRangeFilter>("all");
  const [modal, setModal] = useState<Modal>(null);
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [toast, setToast] = useState("");
  const [cleanupFailed, setCleanupFailed] = useState(false);
  const cleanupRetryIds = useRef(new Set<string>());
  const cleanBirthdayCaches = useCallback(async (targets?: ReadonlySet<string>) => {
    const retryIds = cleanupRetryIds.current;
    const complete = await reconcileBirthdayCaches(targets, undefined, retryIds);
    if (!complete && targets) for (const id of targets) retryIds.add(id);
    if (complete && !targets) retryIds.clear();
    if (!complete || !targets) setCleanupFailed(!complete);
  }, []);
  const [notificationPermissionDenied, setNotificationPermissionDenied] = useState(false);
  const [astroEvents, setAstroEvents] = useState<AstroSnapshot["events"] | null>(null);
  const [nextIngresses, setNextIngresses] = useState<NextIngress[]>([]);
  const [astroLoading, setAstroLoading] = useState(true);
  const [astroError, setAstroError] = useState("");
  const [dailyRefreshKey, setDailyRefreshKey] = useState(0);
  const [timeFocusId, setTimeFocusId] = useState<string | null>(null);
  const [birthdayChartFilter, setBirthdayChartFilter] = useState<NatalReadinessFilter>("all");
  const [astroEventsScrollKey, setAstroEventsScrollKey] = useState(0);
  const [currentSkyScrollKey, setCurrentSkyScrollKey] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const [birthdayView, setBirthdayView] = useState<BirthdayView>(null);
  const [visualSkyFocusId, setVisualSkyFocusId] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const pendingWrite = useRef<AbortController | null>(null);
  const notificationInterrupted = useRef(false);
  const seenSources = useRef({ times: false, birthdays: false });
  const pendingRead = useRef<AbortController | null>(null);
  const [writing, setWriting] = useState(false);
  const [writeError, setWriteError] = useState<{
    status: CollectionWriteError; retryRead?: () => void; retryWrite?: () => void; inline?: boolean;
  } | null>(null);
  const inlineRetry = writeError?.inline ? writeError.retryWrite : undefined;
  function dismissWriteError() {
    pendingRead.current?.abort();
    // Dismissing the warning must not discard the only way to verify this write.
    setWriteError(current => current?.retryWrite ? { ...current, inline: true } : null);
  }
  const closeModal = useCallback(() => {
    pendingWrite.current?.abort();
    pendingRead.current?.abort();
    setWriteError(null);
    setModal(null);
  }, []);
  useEffect(() => () => { pendingRead.current?.abort(); pendingWrite.current?.abort(); }, []);
  const astroEventsScrollIntentRef = useRef(false);
  const currentSkyScrollIntentRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const [times, birthdays] = await readCollections(controller.signal);
        if (controller.signal.aborted) return;
        setTimeState(times);
        setBirthdayState(birthdays);
        if (birthdays.status === "ready") void cleanBirthdayCaches();
        const savedTheme = readTheme(localStorage.getItem("zi-theme"));
        const savedFuture = localStorage.getItem("zi-future-holidays");
        const savedDateRange = readDateRange(localStorage.getItem("zi-date-range"));
        const savedPreferences = readAppPreferences(localStorage.getItem(APP_PREFERENCES_KEY), { dateRange: localStorage.getItem("zi-date-range"), showFutureYears: savedFuture });
        if (savedTheme) setTheme(savedTheme);
        setPreferences(savedPreferences);
        if (savedDateRange) setDateRange(savedDateRange);
        if (supportedSchema(localStorage)) {
          setPreferencesReady(true);
          localStorage.removeItem("zi-hidden-holidays");
          if (times.status === "absent" && birthdays.status === "absent" && localStorage.getItem("zi-schema-version") === null) {
            writeStoredValue(localStorage, "zi-schema-version", String(STORAGE_SCHEMA_VERSION));
          }
        }
      } catch { setToast("Yerel kayıtlar okunamadı. Sayfayı yenileyin."); }
      setHydrated(true);
    }, 0);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [cleanBirthdayCaches]);

  useEffect(() => {
    let disposed = false;
    let removeListener: () => void = () => undefined;
    void listenForTodayWidgetOpen({
      onToday: () => { closeModal(); setActiveTab("today"); },
      onCurrentSky: () => { closeModal(); currentSkyScrollIntentRef.current = true; setCurrentSkyScrollKey((value) => value + 1); setActiveTab("astro"); },
    }).then((remove) => {
      if (disposed) remove();
      else removeListener = remove;
    }).catch(() => undefined);
    return () => { disposed = true; removeListener(); };
  }, [closeModal]);

  useEffect(() => {
    if (!preferencesReady) return;
    try {
      if (!supportedSchema(localStorage)) return;
      const previous = lastDisplay.current;
      if (previous?.theme !== theme) writeStoredValue(localStorage, "zi-theme", theme);
      if (previous?.future !== preferences.showFutureYears) writeStoredValue(localStorage, "zi-future-holidays", String(preferences.showFutureYears));
      if (previous?.dateRange !== dateRange) writeStoredValue(localStorage, "zi-date-range", dateRange);
      lastDisplay.current = { theme, dateRange, future: preferences.showFutureYears };
      void saveOtherPreferences(preferences, lastPreferences.current).catch(() => setToast("Yerel tercihlere erişilemedi."));
      lastPreferences.current = preferences;
    } catch {
      const timer = window.setTimeout(() => setToast("Yerel tercihlere erişilemedi."), 0);
      return () => window.clearTimeout(timer);
    }
  }, [theme, preferences, dateRange, preferencesReady]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => document.documentElement.dataset.theme = theme === "system" ? (media.matches ? "dark" : "light") : theme;
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!hydrated) return;
    if (activeTab === "astro" && (astroEventsScrollIntentRef.current || currentSkyScrollIntentRef.current)) return;
    contentRef.current?.scrollTo({ top: 0, behavior: "auto" });
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [activeTab, hydrated]);

  const currentYear = now.getFullYear();
  const minuteKey = currentSkyMinuteKey(now);
  const filterNow = useMemo(() => new Date(minuteKey * 60_000), [minuteKey]);
  const currentSkyCalculation = useMemo(() => calculateCurrentSkySnapshot(filterNow), [filterNow]);
  const sharedSky = useMemo(() => ({ sky: currentSkyCalculation.astroSky, moon: currentSkyCalculation.astroMoon, calculatedAt: new Date(filterNow) }), [currentSkyCalculation, filterNow]);
  const planetarySnapshot = useMemo(() => calculatePlanetarySnapshot(filterNow), [filterNow]);
  const astroCalculationDay = `${filterNow.getFullYear()}-${filterNow.getMonth() + 1}-${filterNow.getDate()}`;
  const monthRange = useMemo(() => calendarMonthRange(filterNow), [filterNow]);
  const allHolidays = useMemo(() => Array.from({ length: 7 }, (_, index) => holidaysForYear(currentYear - 1 + index)).flat(), [currentYear]);
  const times = useMemo(() => flattenTimeRecords(timeRecords), [timeRecords]);
  const chartFilteredBirthdays = useMemo(() => filterBirthdaysByNatalReadiness(birthdays, birthdayChartFilter), [birthdayChartFilter, birthdays]);
  const zodiacCounts = useMemo(() => birthdayZodiacCounts(chartFilteredBirthdays), [chartFilteredBirthdays]);
  const filteredTimeRecords = useMemo(() => {
    const visible = timeRecords.flatMap<TimeRecord>((record) => {
      if (dateRange !== "month") return [record];
      if (!isTimeGroup(record)) {
        const date = localDate(record.date, record.time);
        return date >= monthRange.start && date <= monthRange.end ? [record] : [];
      }
      const items = record.items.filter((item) => {
        const date = localDate(item.date, item.time);
        return date >= monthRange.start && date <= monthRange.end;
      });
      return items.length ? [{ ...record, items }] : [];
    });
    return sortTimeRecords(visible);
  }, [dateRange, monthRange, timeRecords]);
  const filteredBirthdays = useMemo(() => {
    const dateFiltered = preferences.birthdayDateRange === "month"
      ? chartFilteredBirthdays.map((item) => ({ item, occurrence: birthdayOccurrenceInRange(item, monthRange.start, monthRange.end, filterNow) }))
        .filter((entry): entry is { item: Birthday; occurrence: Date } => entry.occurrence !== null)
        .sort((a, b) => +a.occurrence - +b.occurrence)
        .map((entry) => entry.item)
      : [...chartFilteredBirthdays].sort((a, b) => +nextBirthday(a, filterNow).next - +nextBirthday(b, filterNow).next);
    return filterByBirthdayZodiac(dateFiltered, preferences.birthdayZodiac);
  }, [chartFilteredBirthdays, filterNow, monthRange, preferences.birthdayDateRange, preferences.birthdayZodiac]);
  const defaultHolidays = useMemo(() => upcomingHolidays(allHolidays, filterNow), [allHolidays, filterNow]);
  const filteredHolidays = useMemo(() => {
    const yearPool = preferences.showFutureYears ? holidaysForYear(holidayYear) : undefined;
    if (dateRange === "month") {
      return holidaysInRange(allHolidays, monthRange.start, monthRange.end);
    }
    return yearPool ?? defaultHolidays;
  }, [allHolidays, dateRange, defaultHolidays, holidayYear, monthRange, preferences.showFutureYears]);

  useEffect(() => {
    let disposed = false;
    queueMicrotask(() => { if (!disposed) setAstroLoading(true); });
    const rangeStart = new Date(filterNow.getFullYear(), 0, 1);
    const rangeEnd = new Date(filterNow.getFullYear() + 1, 11, 31, 23, 59, 59, 999);
    getAstroHeavyData({ observation: filterNow, rangeStart, rangeEnd }).then((result) => {
      if (disposed) return;
      setAstroEvents(result.events);
      setNextIngresses(result.nextIngresses);
      setAstroError("");
      setAstroLoading(false);
    }).catch((reason) => {
      if (!disposed) {
        setAstroError(reason instanceof Error ? reason.message : "Hesaplama tamamlanamadı.");
        setAstroLoading(false);
      }
    });
    return () => { disposed = true; };
  // Ağır olay taraması dakika değişiminden bağımsız, gün/yıl ve açık yenileme komutuyla güncellenir.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [astroCalculationDay, dailyRefreshKey]);

  const sharedAstroSnapshot = useMemo<AstroSnapshot | null>(() => astroEvents ? { ...sharedSky, events: astroEvents } : null, [astroEvents, sharedSky]);
  const makeDaily = useCallback((timeRecords: TimeRecord[], birthdays: Birthday[]) => sharedAstroSnapshot ? buildDailySnapshot({
    now: filterNow,
    timeRecords,
    birthdays,
    holidays: allHolidays,
    astro: sharedAstroSnapshot,
    planetary: planetarySnapshot,
    currentSky: currentSkyCalculation.snapshot,
  }) : null, [allHolidays, currentSkyCalculation.snapshot, filterNow, planetarySnapshot, sharedAstroSnapshot]);
  const dailySnapshot = useMemo(() => makeDaily(timeRecords, birthdays), [makeDaily, timeRecords, birthdays]);
  const visualSkyScanKey = Math.floor(filterNow.getTime() / 3_600_000);
  const visualSkyEvents = useMemo<VisualSkyEvent[]>(() => preferences.observerLocation ? detectVisualSkyEvents({ start: new Date(visualSkyScanKey * 3_600_000), location: preferences.observerLocation }) : [], [preferences.observerLocation, visualSkyScanKey]);
  const todaySkyEvent = useMemo(() => preferences.observerLocation ? todayVisualSkyEvent(visualSkyEvents, filterNow, preferences.observerLocation.timezone) : undefined, [filterNow, preferences.observerLocation, visualSkyEvents]);

  // Both native consumers replace previously published data. A preview
  // or an unreadable list must never look like an intentional deletion.
  const collectionsReady = isWritable(timeState.status) && isWritable(birthdayState.status);
  const markUnverified = useCallback((time: CollectionStatus, birthday: CollectionStatus) => {
    if (!isWritable(time)) {
      setTimeState(current => current === timeState ? { ...current, status: time } : current);
    }
    if (!isWritable(birthday)) {
      setBirthdayState(current => current === birthdayState ? { ...current, status: birthday } : current);
    }
  }, [timeState, birthdayState]);
  useEffect(() => {
    if (!hydrated || !collectionsReady || !dailySnapshot || !isNativeAndroid()) return;
    const controller = new AbortController();
    const publish = () => {
      void updateTodayWidgets(dailySnapshot, {
        signal: controller.signal, times: timeState.raw, birthdays: birthdayState.raw,
        observerLocation: preferences.observerLocation, saving: () => !!pendingWrite.current, onInvalid: markUnverified,
        rebuild: current => {
          const times = timesCollection.read(current.times);
          const birthdays = birthdaysCollection.read(current.birthdays);
          if (!isWritable(times.status) || !isWritable(birthdays.status)) return null;
          return makeDaily(times.items, birthdays.items);
        },
      }).catch(() => undefined);
    };
    const onVisibility = () => { if (document.visibilityState === "visible") publish(); };
    publish();
    document.addEventListener("visibilitychange", onVisibility);
    return () => { controller.abort(); document.removeEventListener("visibilitychange", onVisibility); };
  }, [collectionsReady, dailySnapshot, hydrated, makeDaily, markUnverified, timeState.raw, birthdayState.raw, preferences.observerLocation]);

  useEffect(() => {
    if (activeTab !== "times" || !timeFocusId) return;
    const timer = window.setTimeout(() => {
      const target = document.querySelector<HTMLElement>(`[data-testid="time-group-${CSS.escape(timeFocusId)}"], [data-testid="time-${CSS.escape(timeFocusId)}"]`);
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.focus({ preventScroll: true });
      setTimeFocusId(null);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [activeTab, timeFocusId]);

  const syncNotifications = useCallback(async (signal: AbortSignal, onLate: () => void) => {
    if (!hydrated || !preferencesReady || !isNativeAndroid() || signal.aborted) return;
    const settings = await currentNotifications();
    if (signal.aborted) return;
    setPreferences(current => JSON.stringify(current.notifications) === JSON.stringify(settings)
      ? current : { ...current, notifications: settings });
    if (!settings.master) {
      await cancelManagedNotifications(start => withNotificationSettings(settings,
        async () => signal.aborted ? undefined : { task: start() }), onLate);
      return;
    }
    if (!collectionsReady) return;
    const writingNow = () => {
      if (!pendingWrite.current) return false;
      notificationInterrupted.current = true;
      return true;
    };
    if (writingNow()) return;
    const syncNow = new Date();
    const astroEnabled = (["newMoon", "fullMoon", "retroStarts", "retroEnds", "ingresses", "eclipses", "seasons"] as NotificationCategory[])
      .some(category => settings.categories[category]);
    const astroEvents = astroEnabled
      ? (await getAstroHeavyData({ observation: syncNow, rangeStart: syncNow, rangeEnd: addMonths(syncNow, 12) })).events
      : [];
    // A resumed peer may have a newer verified pair. Project it without
    // changing this tab's open forms or its recovery evidence.
    const source = await publishChecked(signal, timeState.raw, birthdayState.raw, async () => true);
    if (!source || signal.aborted) return;
    if (source.time) return markUnverified(source.time.status, source.birthday.status);
    const t = source.newer ? timesCollection.read(source.newer.times) : timeState;
    const b = source.newer ? birthdaysCollection.read(source.newer.birthdays) : birthdayState;
    if (!isWritable(t.status) || !isWritable(b.status)) return;
    const rawTimes = source.newer ? source.newer.times : timeState.raw;
    const rawBirthdays = source.newer ? source.newer.birthdays : birthdayState.raw;
    const seen = seenSources.current;
    seen.times ||= timeState.raw != null || rawTimes != null;
    seen.birthdays ||= birthdayState.raw != null || rawBirthdays != null;
    if ((seen.times && rawTimes === null) || (seen.birthdays && rawBirthdays === null)) return;
    const plan = buildNotificationPlan({
      now: new Date(), preferences: settings, birthdays: b.items,
      times: source.newer ? flattenTimeRecords(t.items) : times, holidays: allHolidays, astroEvents,
    });
    const dispatch: DispatchNotification = start => withNotificationSettings(settings, async () => {
      if (signal.aborted || writingNow()) return;
      // Never strand the settings lock (and master-off) behind a busy collection.
      const check = new AbortController();
      const abort = () => check.abort();
      signal.addEventListener("abort", abort, { once: true });
      const limit = window.setTimeout(abort, 1500);
      try {
        const checked = await publishChecked(check.signal, rawTimes, rawBirthdays, async () => {
          if (writingNow()) throw Error("Write pending");
          return start();
        });
        if (checked?.time && !signal.aborted) markUnverified(checked.time.status, checked.birthday.status);
        if (checked?.task) return { task: checked.task };
      } finally {
        signal.removeEventListener("abort", abort);
        window.clearTimeout(limit);
      }
    });
    const result = await reconcileLocalNotifications(plan, dispatch, onLate);
    if (result && !signal.aborted) setNotificationPermissionDenied(result.permission === "denied");
  }, [allHolidays, collectionsReady, hydrated, markUnverified, timeState, birthdayState, preferencesReady, times]);

  useEffect(() => {
    if (!hydrated || !preferencesReady || !isNativeAndroid()) return;
    let controller = new AbortController();
    let timer: number;
    const refresh = (delay = 0, retry = true) => {
      controller.abort();
      controller = new AbortController();
      const { signal } = controller;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void syncNotifications(signal, () => window.dispatchEvent(new Event("zi-notification-settled"))).catch(() => {
          if (signal.aborted) return;
          if (retry) refresh(500, false);
          else notify("Bildirim planları güncellenemedi.");
        });
      }, delay);
    };
    const onVisibility = () => { if (document.visibilityState === "visible") refresh(); };
    const onLate = () => refresh();
    const onStorage = (event: StorageEvent) => {
      if (event.key === APP_PREFERENCES_KEY || event.key === "zi-times" || event.key === "zi-birthdays") refresh(100);
    };
    refresh(preferences.notifications.master ? 250 : 0);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("storage", onStorage);
    window.addEventListener("zi-notification-settled", onLate);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("zi-notification-settled", onLate);
    };
  }, [hydrated, preferencesReady, preferences.notifications, syncNotifications]);

  function notify(message: string) { setToast(message); }
  async function saveCollection<T extends { id: string }>(
    collection: Collection<T>, base: CollectionSnapshot<T>, next: T[],
    apply: (snapshot: CollectionSnapshot<T>) => void, editId?: string, afterSaved?: () => Promise<void>,
  ) {
    if (pendingWrite.current) return false;
    pendingRead.current?.abort();
    const pending = new AbortController();
    pendingWrite.current = pending;
    setToast("");
    setWriting(true);
    async function retryRead() {
      // Load a new baseline only. The open form must submit its intent again.
      pendingRead.current?.abort();
      const reader = new AbortController();
      pendingRead.current = reader;
      const refreshed = await readCheckedCollection(collection.key, () => hydrateCollection(localStorage, collection), reader.signal);
      if (reader.signal.aborted) return;
      pendingRead.current = null;
      if (canRetryRead(refreshed.status)) {
        setWriteError({ status: "failed", retryRead });
        return;
      }
      // A visible draft or confirmation still belongs to the original row.
      if ((base.raw !== undefined && base.raw !== refreshed.raw) || !canAcceptReread(base, refreshed)) {
        setWriteError({ status: "conflict" });
        return;
      }
      apply(refreshed);
      setWriteError(isWritable(refreshed.status) ? null : { status: "protected" });
    }
    function reportFailure(status: CollectionWriteError) {
      if (!pending.signal.aborted) setWriteError({ status, retryRead: canRetryRead(base.status) ? retryRead : undefined });
    }
    try {
      let result = await commitCollection(browserWriteAccess(pending.signal), collection, base, next, editId);
      while (result.status === "unverified" && result.retry && !pending.signal.aborted) {
        // No storage lock is held while the user decides. Resume the original
        // submit handler only when the same operation has been confirmed.
        const retry = await new Promise<boolean>(resolve => {
          const cancel = () => resolve(false);
          pending.signal.addEventListener("abort", cancel, { once: true });
          setWriteError({ status: "unverified", retryWrite: () => {
            pending.signal.removeEventListener("abort", cancel);
            setWriteError(null);
            resolve(true);
          } });
        });
        if (!retry) return false;
        result = await result.retry();
      }
      if (result.status === "saved") {
        await afterSaved?.();
        apply(result.snapshot);
        return true;
      }
      reportFailure(result.status);
    } catch {
      reportFailure("failed");
    } finally {
      pendingWrite.current = null;
      setWriting(false);
      if (notificationInterrupted.current) {
        notificationInterrupted.current = false;
        window.dispatchEvent(new Event("zi-notification-settled"));
      }
    }
    return false;
  }
  function saveTimeRecords(next: TimeRecord[], editId?: string) {
    return saveCollection(timesCollection, timeState, next, setTimeState, editId);
  }
  function saveBirthdays(next: Birthday[], editId?: string) {
    const { items, targets } = prepareBirthdayChange(birthdays, next, uid);
    return saveCollection(birthdaysCollection, birthdayState, items, setBirthdayState, editId,
      targets.size ? () => cleanBirthdayCaches(targets) : undefined);
  }
  function chooseTheme(next: ThemeMode) {
    setTheme(next);
  }
  function chooseDateRange(next: DateRangeFilter) {
    setDateRange(next);
  }
  function updatePreferences(update: (current: typeof preferences) => typeof preferences) {
    setPreferences((current) => update(current));
  }
  function chooseBirthdayDateRange(next: DateRangeFilter) {
    updatePreferences((current) => ({ ...current, birthdayDateRange: next }));
  }
  function chooseBirthdayZodiac(next: BirthdayZodiacFilter) {
    updatePreferences((current) => ({ ...current, birthdayZodiac: next }));
  }
  function chooseFutureYears(next: boolean) {
    updatePreferences((current) => ({ ...current, showFutureYears: next }));
  }
  function editNotifications(update: (current: NotificationPreferences) => NotificationPreferences, intent?: string) {
    void changeNotifications(update, intent).then(notifications => {
      if (notifications) setPreferences(current => ({ ...current, notifications }));
    }).catch(() => notify("Bildirim tercihleri kaydedilemedi."));
  }
  async function chooseNotificationMaster(next: boolean) {
    const intent = await beginMasterChange().catch(() => null);
    if (!intent) { notify("Bildirim tercihleri kaydedilemedi."); return; }
    if (next) {
      try {
        const permission = await ensureLocalNotificationPermission(true);
        if (permission === "denied") {
          setNotificationPermissionDenied(true);
          notify("Bildirim izni verilmedi.");
          return;
        }
      } catch { notify("Bildirim izni kontrol edilemedi."); return; }
    }
    setNotificationPermissionDenied(false);
    editNotifications(current => ({ ...current, master: next }), intent);
  }
  function chooseNotificationCategory(category: NotificationCategory, enabled: boolean) {
    editNotifications(current => ({ ...current, categories: { ...current.categories, [category]: enabled } }));
  }
  function chooseNotificationOffset(category: TimedNotificationCategory, offset: NotificationOffset, enabled: boolean) {
    editNotifications(current => {
      const selected = current.offsets[category];
      const next = enabled ? [...new Set([...selected, offset])] : selected.filter(item => item !== offset);
      return { ...current, offsets: { ...current.offsets, [category]: next } };
    });
  }
  function chooseNotificationHour(category: TimedNotificationCategory, hour: string) {
    if (hour) editNotifications(current => ({ ...current, hours: { ...current.hours, [category]: hour } }));
  }
  function openCreate() { setModal(activeTab === "birthdays" ? { kind: "birthday" } : { kind: "time-choice" }); }
  async function confirmDelete() {
    if (!modal || modal.kind !== "delete") return;
    if (inlineRetry) return inlineRetry();
    const saved = modal.itemType === "birthday"
      ? await saveBirthdays(birthdays.filter((item) => item.id !== modal.id))
      : await saveTimeRecords(modal.groupId
        ? timeRecords.map((record) => isTimeGroup(record) && record.id === modal.groupId
          ? { ...record, items: record.items.filter((item) => item.id !== modal.id) } : record)
        : timeRecords.filter((item) => item.id !== modal.id));
    if (!saved) return;
    setModal(null); notify("Kayıt silindi.");
  }
  function openTodayDestination(destination: "times" | "birthdays" | "holidays" | "astro", focusId?: string) {
    if (destination === "times" && focusId) setTimeFocusId(focusId);
    setActiveTab(destination);
  }
  function openTodayAstroEvents() {
    astroEventsScrollIntentRef.current = true;
    setAstroEventsScrollKey((value) => value + 1);
    setActiveTab("astro");
  }
  function openCurrentSky() {
    currentSkyScrollIntentRef.current = true;
    setCurrentSkyScrollKey((value) => value + 1);
    setActiveTab("astro");
  }
  const consumeAstroEventsScrollIntent = useCallback(() => {
    astroEventsScrollIntentRef.current = false;
  }, []);
  const consumeCurrentSkyScrollIntent = useCallback(() => { currentSkyScrollIntentRef.current = false; }, []);
  function openBottomTab(tab: AppTab) {
    if (tab === "astro") { astroEventsScrollIntentRef.current = false; currentSkyScrollIntentRef.current = false; }
    setBirthdayView(null);
    setActiveTab(tab);
  }

  const birthdayViewPerson = birthdayView ? birthdays.find((person) => person.id === birthdayView.personId) : undefined;

  if (!hydrated) {
    return <main className="stage"><section className="phone-shell app-loading" aria-label="Uygulama hazırlanıyor"><p>Zamanların hazırlanıyor…</p></section></main>;
  }

  return (
    <main className="stage">
      <section className="phone-shell" aria-label="Zamanın İçinde mobil önizleme" inert={writing}>
        <header className="topbar">
          <button type="button" className="settings-gear" onClick={() => setActiveTab("settings")} aria-label="Ayarları aç"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 0 0-.08-1l2-1.55-2-3.4-2.45 1a7.5 7.5 0 0 0-1.75-1L14.35 3h-4.1l-.37 3.05a7.5 7.5 0 0 0-1.75 1l-2.45-1-2 3.4 2 1.55a7 7 0 0 0 0 2l-2 1.55 2 3.4 2.45-1a7.5 7.5 0 0 0 1.75 1l.37 3.05h4.1l.37-3.05a7.5 7.5 0 0 0 1.75-1l2.45 1 2-3.4-2-1.55c.05-.33.08-.66.08-1Z" /></svg></button>
          <h1>Zamanın İçinde</h1>
          <time>{formatTurkishDate(now)}</time>
        </header>

        <div className="content" ref={contentRef}>
          {activeTab === "today" && !collectionsReady &&
            <p className="form-error" role="status">{recoveryText().today}</p>}
          {cleanupFailed && <div className="form-error" role="alert">
            <p>Eski doğum haritası veya gökyüzü verileri bu cihazda kalmış olabilir.</p>
            <button type="button" className="secondary-button" onClick={() => void cleanBirthdayCaches()}>Temizliği yeniden dene</button>
          </div>}
          {activeTab === "today" && <TodayScreen snapshot={dailySnapshot} loading={astroLoading} visualSkyEvent={todaySkyEvent} onOpenVisualSkyEvent={(event) => { setVisualSkyFocusId(event.id); setActiveTab("astro"); }} onOpen={openTodayDestination} onOpenAstroEvents={openTodayAstroEvents} onOpenCurrentSky={openCurrentSky} onRefresh={() => setDailyRefreshKey((value) => value + 1)} onShare={() => setShareOpen(true)} />}

          {activeTab === "times" && (
            <section aria-labelledby="times-title">
              <CollectionRecovery collection={timesCollection} snapshot={timeState} onRead={setTimeState} disabled={writing || !!modal} />
              <div className="section-heading"><h2 id="times-title">Zamanlar</h2><FilterSelect label="Zamanlar filtresi" value={dateRange} onChange={chooseDateRange} /></div>
              <div className="card-list">
                {isWritable(timeState.status) && filteredTimeRecords.length === 0 && <EmptyState text={dateRange === "month" ? "±1 ay içinde kayıt bulunmuyor." : "Henüz kayıt eklenmedi."} hint={dateRange === "all" ? "İlk önemli tarihini eklemek için + butonuna dokun." : undefined} />}
                {filteredTimeRecords.map((record) => {
                  if (isTimeGroup(record)) {
                    const source = timeRecords.find((item): item is TimeGroup => isTimeGroup(item) && item.id === record.id) ?? record;
                    return <TimeGroupCard
                      group={record}
                      totalCount={source.items.length}
                      now={now}
                      key={record.id}
                      onToggle={() => saveTimeRecords(timeRecords.map((item) => isTimeGroup(item) && item.id === record.id ? { ...item, collapsed: !item.collapsed } : item), record.id)}
                      onRename={() => setModal({ kind: "group", item: source })}
                      onAdd={() => setModal({ kind: "time", groupId: record.id })}
                      onDelete={() => setModal({ kind: "delete", itemType: "group", id: record.id })}
                      onEditItem={(item) => setModal({ kind: "time", item, groupId: record.id })}
                      onDeleteItem={(item) => setModal({ kind: "delete", itemType: "time", id: item.id, groupId: record.id })}
                    />;
                  }
                  const item = record;
                  const info = relativeCalendarDiff(localDate(item.date, item.time), now);
                  return <article className={`time-card ${info.direction}`} key={item.id} data-testid={`time-${item.id}`}>
                    <div className="card-top"><div className="card-title"><div><h3>{item.title}</h3><p>{formatStoredDate(item.date, item.time)}</p></div></div><CardIconActions onEdit={() => setModal({ kind: "time", item })} onConvert={() => setModal({ kind: "convert-time", item })} onDelete={() => setModal({ kind: "delete", itemType: "time", id: item.id })} /></div>
                    <CounterDisplay parts={info.parts} direction={info.direction} className="duration" testId={`counter-${item.id}`} target={localDate(item.date, item.time)} now={now} />
                  </article>;
                })}
              </div>
            </section>
          )}

          {activeTab === "birthdays" && !birthdayView && (
            <section aria-labelledby="birthdays-title">
              <CollectionRecovery collection={birthdaysCollection} snapshot={birthdayState} disabled={writing || !!modal}
                onRead={next => {
                  setBirthdayState(next);
                  if (next.status === "ready") void cleanBirthdayCaches();
                }} />
              <div className="section-heading birthday-heading"><h2 id="birthdays-title">Doğum Günleri</h2><div className="section-tools"><button className="text-button" onClick={() => setModal({ kind: "contacts", mode: preferences.lastContactSyncAt ? "sync" : "import" })}>{preferences.lastContactSyncAt ? "Rehberi güncelle" : "Rehberden aktar"}</button><FilterSelect label="Doğum günleri tarih filtresi" value={preferences.birthdayDateRange} onChange={chooseBirthdayDateRange} /></div></div>
              {preferences.lastContactSyncAt && <p className="last-sync">Son güncelleme: {formatTurkishDateTime(new Date(preferences.lastContactSyncAt))}</p>}
              <div className="birthday-chart-filter" role="group" aria-label="Doğum haritası filtresi">
                {(["all", "with-chart"] as NatalReadinessFilter[]).map((filter) => <button type="button" aria-pressed={birthdayChartFilter === filter} className={birthdayChartFilter === filter ? "selected" : ""} onClick={() => setBirthdayChartFilter(filter)} key={filter}>{BIRTHDAY_CHART_FILTER_LABELS[typeof document !== "undefined" && document.documentElement.lang.startsWith("en") ? "en" : "tr"][filter]}</button>)}
              </div>
              <div className="zodiac-chips" role="group" aria-label="Doğum günü burç filtresi">
                {(["all", ...BIRTHDAY_ZODIAC_SIGNS] as BirthdayZodiacFilter[]).map((sign) => <button type="button" aria-pressed={preferences.birthdayZodiac === sign} className={preferences.birthdayZodiac === sign ? "selected" : ""} onClick={() => chooseBirthdayZodiac(sign)} key={sign}><span>{sign === "all" ? "Tümü" : sign}</span><small>{zodiacCounts[sign]}</small></button>)}
              </div>
              <div className="card-list">
                {isWritable(birthdayState.status) && filteredBirthdays.length === 0 && <EmptyState text={birthdays.length === 0 ? "Henüz doğum günü eklenmedi." : "Bu filtrelerde doğum günü bulunmuyor."} hint={birthdays.length === 0 ? "Elle ekle veya Android rehberinden aktar." : undefined} />}
                {filteredBirthdays.map((item) => {
                  const info = nextBirthday(item, now);
                  const age = currentBirthdayAge(item, now);
                  return <article className="birthday-card birthday-card-clickable" role="button" tabIndex={0} aria-label={`${item.name} kişi detayını aç`} onClick={() => setBirthdayView({ kind: "detail", personId: item.id })} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setBirthdayView({ kind: "detail", personId: item.id }); } }} key={item.id}>
                    <div className="birthday-main"><div><h3 dir="auto">{item.name}{age !== undefined && <span className="birthday-age"> · {age}</span>}</h3><p>{formatBirthdayDate(item)}</p></div><CardIconActions onNatal={isNatalReady(item) ? () => setBirthdayView({ kind: "natal", personId: item.id, returnTo: "list" }) : undefined} onEdit={() => setModal({ kind: "birthday", item })} onDelete={() => setModal({ kind: "delete", itemType: "birthday", id: item.id })} /></div>
                    <CounterDisplay parts={info.parts} direction={info.direction} className="duration birthday-countdown" testId={`birthday-counter-${item.id}`} target={info.next} now={now} />
                  </article>;
                })}
              </div>
            </section>
          )}

          {activeTab === "birthdays" && birthdayView?.kind === "detail" && birthdayViewPerson && <BirthdayDetailScreen person={birthdayViewPerson} now={now} onBack={() => setBirthdayView(null)} onEdit={() => setModal({ kind: "birthday", item: birthdayViewPerson })} onOpenNatal={isNatalReady(birthdayViewPerson) ? () => setBirthdayView({ kind: "natal", personId: birthdayViewPerson.id, returnTo: "detail" }) : undefined} onOpenBirthSky={isNatalReady(birthdayViewPerson) ? () => setBirthdayView({ kind: "birth-sky", personId: birthdayViewPerson.id, returnTo: "detail" }) : undefined} />}
          {activeTab === "birthdays" && birthdayView?.kind === "natal" && birthdayViewPerson && isNatalReady(birthdayViewPerson) && <NatalChartScreen person={birthdayViewPerson} settings={preferences.natal} onBack={() => setBirthdayView(birthdayView.returnTo === "detail" ? { kind: "detail", personId: birthdayViewPerson.id } : null)} />}
          {activeTab === "birthdays" && birthdayView?.kind === "birth-sky" && birthdayViewPerson && isNatalReady(birthdayViewPerson) && <BirthSkyScreen person={birthdayViewPerson} onMessage={notify} onBack={() => setBirthdayView(birthdayView.returnTo === "detail" ? { kind: "detail", personId: birthdayViewPerson.id } : null)} />}

          {activeTab === "holidays" && (
            <section aria-labelledby="holidays-title">
              <div className="section-heading holiday-heading"><h2 id="holidays-title">Resmî Tatiller</h2><div className="section-tools holiday-filter-tools"><FilterSelect label="Resmî tatiller filtresi" value={dateRange} onChange={chooseDateRange} /><label className="compact-switch" htmlFor="future-years"><span>Gelecek yıllar</span><input id="future-years" type="checkbox" checked={preferences.showFutureYears} onChange={(e) => chooseFutureYears(e.target.checked)} /><i /></label></div></div>
              {preferences.showFutureYears && <label className="year-select compact-year-select">Yıl<select value={holidayYear} onChange={(e) => setHolidayYear(Number(e.target.value))}>{Object.keys(RELIGIOUS_HOLIDAY_YEARS).map((year) => <option value={year} key={year}>{year}</option>)}</select></label>}
              <div className="holiday-list">
                {filteredHolidays.length === 0 && <EmptyState text={dateRange === "month" ? "±1 ay içinde kayıt bulunmuyor." : "Gösterilecek tatil bulunmuyor."} />}
                {filteredHolidays.map((item) => {
                  const start = holidayStart(item);
                  const { direction, parts } = relativeCalendarDiff(start, now);
                  return <article className="holiday-card" key={`${item.key}-${item.start}`}><div className="holiday-copy"><div><h3>{holidayDisplayName(item)}</h3></div><p>{holidayDateText(item)}</p><CounterDisplay parts={parts} direction={direction} testId={`holiday-counter-${item.key}`} target={start} now={now} /></div></article>;
                })}
              </div>
              <p className="data-note">Dini bayram tarihleri 2026–2030 için yerel veri olarak eklenmiştir.</p>
            </section>
          )}

          {activeTab === "astro" && <AstroScreen sectionOrder={preferences.astroSectionOrder} onSectionOrderChange={(order) => setPreferences((current) => ({ ...current, astroSectionOrder: order }))} now={now} dateRange={dateRange} onDateRangeChange={chooseDateRange} snapshot={sharedAstroSnapshot} currentSky={currentSkyCalculation.snapshot} nextIngresses={nextIngresses} loading={astroLoading} error={astroError} observerLocation={preferences.observerLocation} visualSkyEvents={visualSkyEvents} visualSkyFocusId={visualSkyFocusId} onVisualSkyFocusHandled={() => setVisualSkyFocusId(null)} onMessage={notify} currentSkyScrollKey={currentSkyScrollKey} onCurrentSkyScrollHandled={consumeCurrentSkyScrollIntent} eventsScrollKey={astroEventsScrollKey} onEventsScrollHandled={consumeAstroEventsScrollIntent} />}

          {activeTab === "settings" && (
            <section aria-labelledby="settings-title">
              <div className="section-heading"><h2 id="settings-title">Ayarlar</h2></div>
              <div className="settings-card theme-row"><h3>Tema</h3><div className="theme-picker" role="radiogroup" aria-label="Tema seçimi">{(["light", "dark", "system"] as ThemeMode[]).map((mode) => <button role="radio" aria-checked={theme === mode} className={theme === mode ? "selected" : ""} onClick={() => chooseTheme(mode)} key={mode}>{mode === "system" ? "Sistem" : mode === "light" ? "Açık" : "Koyu"}</button>)}</div></div>
              <button className="settings-card action-card" onClick={() => { setActiveTab("birthdays"); setModal({ kind: "contacts", mode: preferences.lastContactSyncAt ? "sync" : "import" }); }}><div><strong>{preferences.lastContactSyncAt ? "Rehberi güncelle" : "Rehberden aktar"}</strong><small>Doğum günü olan gerçek kişiler yalnızca cihazda işlenir</small></div><b>›</b></button>
              <SkyLocationSettings value={preferences.observerLocation} onChange={(observerLocation) => updatePreferences((current) => ({ ...current, observerLocation }))} />
              <NatalSettingsPanel settings={preferences.natal} onChange={(natal) => updatePreferences((current) => ({ ...current, natal }))} />
              <NotificationSettings preferences={preferences.notifications} permissionDenied={notificationPermissionDenied} onMasterChange={(enabled) => void chooseNotificationMaster(enabled)} onCategoryChange={chooseNotificationCategory} onOffsetChange={chooseNotificationOffset} onHourChange={chooseNotificationHour} onOpenSettings={() => void openNativeAppSettings()} />
              <div className="about"><p>Zamanın İçinde</p><span>HTML Önizleme · v0.7</span></div>
            </section>
          )}
        </div>

        {(activeTab === "times" || (activeTab === "birthdays" && !birthdayView)) && <button className="fab" aria-label={activeTab === "times" ? "Yeni zaman ekle" : "Doğum günü ekle"} onClick={openCreate}>+</button>}
        <nav className="bottom-nav" aria-label="Ana menü">{NAV.map((item) => <button data-tab={item.id} className={activeTab === item.id ? "active" : ""} aria-label={item.label} aria-current={activeTab === item.id ? "page" : undefined} onClick={() => openBottomTab(item.id)} key={item.id}><span><NavIcon name={item.icon} /></span><small>{item.label}</small></button>)}</nav>
      </section>

      <CollectionWriting.Provider value={{ writing, retry: inlineRetry }}>
      {modal?.kind === "time-choice" && <TimeChoiceSheet onClose={closeModal} onSingle={() => setModal({ kind: "time" })} onGroup={() => setModal({ kind: "group" })} />}
      {shareOpen && dailySnapshot && <ShareSkySheet snapshot={dailySnapshot} onClose={() => setShareOpen(false)} onMessage={notify} />}
      {modal?.kind === "time" && <TimeSheet item={modal.item} onClose={closeModal} onSave={async (saved) => {
        const groupId = modal.groupId;
        if (groupId) {
          const next = saved.id
            ? timeRecords.map((record) => !isTimeGroup(record) || record.id !== groupId ? record : { ...record, items: record.items.map((item) => item.id === saved.id ? { ...item, ...saved } as TimeEntry : item) })
            : appendTimeEntryToGroup(timeRecords, groupId, { ...saved, id: uid() } as TimeEntry);
          if (!await saveTimeRecords(next, groupId)) return;
        } else {
          const next = saved.id
            ? timeRecords.map((record) => !isTimeGroup(record) && record.id === saved.id ? { ...record, ...saved } as TimeEntry : record)
            : [{ ...saved, id: uid() } as TimeEntry, ...timeRecords];
          if (!await saveTimeRecords(next, saved.id)) return;
        }
        setModal(null); notify(saved.id ? "Kayıt güncellendi." : "Yeni zaman eklendi.");
      }} />}
      {modal?.kind === "group" && <TimeGroupSheet item={modal.item} onClose={closeModal} onSave={async ({ title, firstItem }) => {
        if (modal.item) {
          const next = timeRecords.map((record) => isTimeGroup(record) && record.id === modal.item!.id ? { ...record, title } : record);
          if (!await saveTimeRecords(next, modal.item.id)) return;
          notify("Grup adı güncellendi.");
        } else if (firstItem) {
          const group: TimeGroup = { kind: "group", id: uid(), title, createdAt: new Date().toISOString(), collapsed: false, items: [{ ...firstItem, id: uid() }] };
          if (!await saveTimeRecords([group, ...timeRecords])) return;
          notify("Zaman grubu oluşturuldu.");
        }
        setModal(null);
      }} />}
      {modal?.kind === "convert-time" && <ConvertTimeToGroupSheet item={modal.item} onClose={closeModal} onSave={async (title) => {
        const next = convertTimeEntryToGroup(timeRecords, modal.item.id, title, uid(), new Date().toISOString());
        if (next === timeRecords) { notify("Kayıt gruba dönüştürülemedi."); return; }
        if (!await saveTimeRecords(next)) return;
        setModal(null);
        notify("Tekil zaman gruba dönüştürüldü.");
      }} />}
      {modal?.kind === "birthday" && <BirthdaySheet item={modal.item} onClose={closeModal} onSave={async (saved) => {
        const next = saved.id
          ? birthdays.map((item) => item.id === saved.id ? { ...item, ...saved, ...(item.source === "contacts" ? { userModified: true } : {}) } as Birthday : item)
          : [{ ...saved, id: uid(), source: "manual" } as Birthday, ...birthdays];
        if (!await saveBirthdays(next, saved.id)) return;
        setModal(null);
        notify(saved.id ? "Doğum günü güncellendi." : "Doğum günü eklendi.");
      }} />}
      {modal?.kind === "contacts" && <ContactSheet mode={modal.mode} birthdays={birthdays} onClose={closeModal} onImport={async (selected, syncedAt) => {
        const fresh = selected.filter((contact) => !birthdays.some((item) => item.source === "contacts" && item.contactId === contact.id));
        if (fresh.length && !await saveBirthdays([...fresh.map((item) => createContactBirthday(item, uid(), syncedAt)), ...birthdays])) return;
        updatePreferences((current) => ({ ...current, lastContactSyncAt: syncedAt }));
        setModal(null);
        notify(fresh.length ? `${fresh.length} kişi aktarıldı.` : "Yeni kişi bulunamadı.");
      }} onSync={async (preview, syncedAt) => {
        const next = applyContactSync(birthdays, preview, syncedAt, uid);
        if (!await saveBirthdays(next)) return;
        updatePreferences((current) => ({ ...current, lastContactSyncAt: syncedAt }));
        setModal(null);
        notify(`${preview.added.length} yeni, ${preview.changed.length} güncellenen kişi işlendi.`);
      }} />}
      </CollectionWriting.Provider>
      {modal?.kind === "delete" && (!writeError || inlineRetry) &&
        <ConfirmDeleteDialog group={modal.itemType === "group"} onClose={closeModal} onConfirm={confirmDelete} retry={!!inlineRetry} />}
      {!modal && inlineRetry && <div className="toast" role="alert">
        <button type="button" className="secondary-button" onClick={closeModal}>Vazgeç</button>
        <button type="button" className="primary-button" onClick={inlineRetry}>{RETRY_WRITE}</button>
      </div>}
      {writeError && !inlineRetry && <ModalLayer onClose={dismissWriteError}>
        <section className="confirm-box" role="alertdialog" aria-modal="true" aria-labelledby="write-title" aria-describedby="write-description">
          <h2 id="write-title">{writeError.status === "unverified" ? "Kayıt doğrulanamadı" : "Kaydedilemedi"}</h2>
          <p id="write-description" role="alert">{writeError.retryWrite
            ? "İşlem kaydedilmiş olabilir. Önce sonucu kontrol edeceğiz. Kayıt hâlâ eskiyse aynı işlemi tekrar deneyeceğiz."
            : writeMessages[writeError.status]}</p>
          <div className="confirm-actions">
            <button className="secondary-button" onClick={dismissWriteError}>Geri dön</button>
            {writeError.retryWrite && <button className="primary-button" onClick={writeError.retryWrite}>{RETRY_WRITE}</button>}
            {writeError.retryRead && <button className="primary-button" onClick={writeError.retryRead}>Kayıtları yeniden oku</button>}
            {writeError.status === "conflict" && <button className="primary-button" onClick={() => window.location.reload()}>Kaydetmeden yenile</button>}
          </div>
        </section>
      </ModalLayer>}
      {toast && <div className="toast" role="status"><span>{toast}</span></div>}
    </main>
  );
}

const ASTRO_FILTERS: { value: AstroCategory; label: string }[] = [
  { value: "all", label: "Tümü" },
  { value: "moon", label: "Ay Fazları" },
  { value: "retro", label: "Retrolar" },
  { value: "eclipse", label: "Tutulmalar" },
  { value: "ingress", label: "Burç Geçişleri" },
  { value: "season", label: "Mevsimsel Olaylar" },
];

function astroEventIcon(category: string, title: string) {
  if (category === "moon") return title.includes("Dolunay") ? "●" : "○";
  if (category === "retro") return title.includes("Direkt") ? "↻" : "↺";
  if (category === "eclipse") return "◐";
  if (category === "ingress") return "→";
  return "◇";
}

const MoonPhaseVisual = memo(function MoonPhaseVisual({ phaseAngle, illumination }: { phaseAngle: number; illumination: number }) {
  const geometry = moonPhaseGeometry(phaseAngle);
  return <svg className="moon-disc" viewBox="0 0 96 96" role="img" aria-label={`Ay diski, yüzde ${illumination} aydınlık`} data-waxing={geometry.waxing} data-lit-side={geometry.litSide} data-illumination={illumination}>
    <defs><radialGradient id="moon-light-gradient" cx="36%" cy="32%" r="70%"><stop offset="0" stopColor="var(--moon-highlight)" /><stop offset="1" stopColor="var(--moon-light)" /></radialGradient><filter id="moon-soft-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.6" /></filter></defs>
    <circle className="moon-disc-glow" cx="48" cy="48" r="44" filter="url(#moon-soft-glow)" />
    <circle className="moon-disc-shadow" cx="48" cy="48" r="42" />
    <path className="moon-disc-light" fill="url(#moon-light-gradient)" d={geometry.path} />
    <circle className="moon-disc-rim" cx="48" cy="48" r="42" />
  </svg>;
});

function AstroScreen({ sectionOrder = [...DEFAULT_ASTRO_SECTION_ORDER], onSectionOrderChange = () => {}, now, dateRange, onDateRangeChange, snapshot, currentSky, nextIngresses, loading, error, observerLocation, visualSkyEvents, visualSkyFocusId, onVisualSkyFocusHandled, onMessage, currentSkyScrollKey, onCurrentSkyScrollHandled, eventsScrollKey, onEventsScrollHandled }: {
  sectionOrder?: AstroSectionId[];
  onSectionOrderChange?: (order: AstroSectionId[]) => void;
  now: Date;
  dateRange: DateRangeFilter;
  onDateRangeChange: (value: DateRangeFilter) => void;
  snapshot: AstroSnapshot | null;
  currentSky: CurrentSkySnapshot;
  nextIngresses: NextIngress[];
  loading: boolean;
  error: string;
  observerLocation?: ObserverLocation;
  visualSkyEvents: VisualSkyEvent[];
  visualSkyFocusId?: string | null;
  onVisualSkyFocusHandled: () => void;
  onMessage: (message: string) => void;
  currentSkyScrollKey: number;
  onCurrentSkyScrollHandled: () => void;
  eventsScrollKey: number;
  onEventsScrollHandled: () => void;
}) {
  const [filter, setFilter] = useState<AstroCategory>("all");
  const [openBodies, setOpenBodies] = useState<Set<string>>(() => new Set());
  const eventsAnchorRef = useRef<HTMLElement>(null);
  const currentSkyAnchorRef = useRef<HTMLElement>(null);
  const handledEventsScrollKey = useRef(0);
  const handledCurrentSkyScrollKey = useRef(0);
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  useEffect(() => {
    if (!currentSkyScrollKey || handledCurrentSkyScrollKey.current === currentSkyScrollKey || !currentSkyAnchorRef.current) return;
    handledCurrentSkyScrollKey.current = currentSkyScrollKey;
    currentSkyAnchorRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    queueMicrotask(onCurrentSkyScrollHandled);
  }, [currentSkyScrollKey, onCurrentSkyScrollHandled, snapshot]);

  useEffect(() => {
    if (!snapshot || !eventsScrollKey || handledEventsScrollKey.current === eventsScrollKey || !eventsAnchorRef.current) return;
    handledEventsScrollKey.current = eventsScrollKey;
    eventsAnchorRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    queueMicrotask(onEventsScrollHandled);
  }, [eventsScrollKey, onEventsScrollHandled, snapshot]);

  const eventRange = dateRange === "month" ? calendarMonthRange(now) : undefined;
  const events = snapshot ? visibleAstroEvents(snapshot.events, now, filter, eventRange) : [];
  const families = groupAstroEventFamilies(events);
  const allOpen = currentSky.bodies.length > 0 && currentSky.bodies.every((item) => openBodies.has(String(item.bodyId)));
  const someOpen = currentSky.bodies.some((item) => openBodies.has(String(item.bodyId)));
  return <section aria-labelledby="astro-title" className="astro-screen">
    <div className="section-heading"><div><h2 id="astro-title">Astrolojik Takvim</h2><p className="section-subtitle">Tropikal · Jeosantrik · {localZone}</p></div></div>

    <AstroSections order={sectionOrder} onChange={onSectionOrderChange} sections={{
      solar: <LiveSolarSystemCard now={now} observerLocation={observerLocation} />,
      visual: <VisualSkyPanel now={now} location={observerLocation} events={visualSkyEvents} focusEventId={visualSkyFocusId} onFocusHandled={onVisualSkyFocusHandled} onMessage={onMessage} />,
      current: snapshot ? (
      <section className="astro-panel current-sky-anchor" ref={currentSkyAnchorRef} aria-labelledby="sky-now-title">
        <div className="astro-panel-head"><div className="current-sky-heading"><h3 id="sky-now-title">Anlık Gökyüzü</h3><time dateTime={currentSky.timestamp.toISOString()}>{formatTurkishDateTime(currentSky.timestamp)}</time></div><button type="button" className="sky-expand-toggle" role="checkbox" aria-checked={allOpen ? true : someOpen ? "mixed" : false} aria-label="Tüm gezegen ayrıntılarını aç/kapat" onClick={() => setOpenBodies(allOpen ? new Set() : new Set(currentSky.bodies.map((item) => String(item.bodyId))))}><i aria-hidden="true" /></button></div>
        <div className="sky-list">{currentSky.bodies.map((item) => {
          const ingress = nextIngresses.find((entry) => entry.bodyId === item.bodyId);
          const bodyKey = String(item.bodyId);
          const isOpen = openBodies.has(bodyKey);
          const panelId = `ingress-${item.bodyId}`;
          return <div className="sky-item" data-body={item.id} key={item.id}>
            <button className="sky-row" type="button" aria-expanded={isOpen} aria-controls={panelId} onClick={() => setOpenBodies((current) => { const next = new Set(current); if (next.has(bodyKey)) next.delete(bodyKey); else next.add(bodyKey); return next; })}><strong><i aria-hidden="true">{item.glyph}</i><span>{item.name}</span></strong><span className="astro-sky-value">{formatZodiacDegree(item.signDegree, item.signMinute)} {item.sign}</span>{item.retrograde ? <b title="Retro hareket">R</b> : <i aria-hidden="true" />}<em aria-hidden="true">⌄</em></button>
            {isOpen && <div className="ingress-detail" id={panelId}><PlanetMotif body={item.id} />{ingress ? <IngressDetails ingress={ingress} now={now} /> : <p>Bu hesaplama henüz uygulanmadı.</p>}</div>}
          </div>;
        })}</div>
      </section>
      ) : null,
    }} />

    {loading && !snapshot && <div className="astro-loading" role="status">Gökyüzü hesaplanıyor…</div>}
    {error && <div className="astro-error"><strong>Bu hesaplama henüz uygulanmadı.</strong><span>{error}</span></div>}

    {snapshot && <>


      <section className="astro-panel moon-panel" aria-labelledby="moon-title">
        <div className="astro-panel-head moon-panel-head"><h3 id="moon-title">Ay Durumu</h3><strong>{snapshot.moon.phase}</strong></div>
        <div className="moon-status-layout"><MoonPhaseVisual phaseAngle={snapshot.moon.phaseAngle} illumination={snapshot.moon.illumination} /><div className="moon-status-copy"><strong>%{snapshot.moon.illumination} <small>Aydınlık</small></strong><span>{snapshot.moon.position.text}</span></div></div>
        <div className="moon-next-panel"><small>Sonraki ana faz</small><strong>{snapshot.moon.nextPhase}</strong><time dateTime={snapshot.moon.nextPhaseAt.toISOString()}>{formatTurkishDateTime(snapshot.moon.nextPhaseAt)}</time></div>
        <RelativeCounter target={snapshot.moon.nextPhaseAt} now={now} className="moon-counter" />
      </section>

      <div className="astro-controls" aria-label="Astrolojik olay filtreleri">
        <label><span>Olay</span><select value={filter} onChange={(event) => setFilter(event.target.value as AstroCategory)}>{ASTRO_FILTERS.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select></label>
        <label><span>Tarih</span><select value={dateRange} onChange={(event) => onDateRangeChange(event.target.value as DateRangeFilter)}><option value="all">Tümü</option><option value="month">±1 Ay</option></select></label>
      </div>

      <section className="astro-events-anchor" ref={eventsAnchorRef} aria-labelledby="astro-events-title">
        <div className="astro-list-head"><h3 id="astro-events-title">Olaylar</h3><span>{families.length} aile · {events.length} olay</span></div>
        <div className="astro-event-list">
          {events.length === 0 && <EmptyState text="Bu aralıkta olay bulunmuyor." />}
          {families.map((family) => <AstroFamilyCard key={family.id} family={family} now={now} />)}
        </div>
      </section>
      <p className="data-note">Konumlar UTC anında Astronomy Engine ile hesaplanır; tarihler cihazın {localZone} saatinde gösterilir.</p>
    </>}
  </section>;
}

function AstroFamilyCard({ family, now }: { family: AstroEventFamily; now: Date }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedIndex = family.occurrences.findIndex((item) => item.event.id === selectedId);
  const index = selectedIndex >= 0 ? selectedIndex : initialFamilyOccurrence(family);
  const { event, state, target } = family.occurrences[index];
  const select = (direction: -1 | 1) => setSelectedId(family.occurrences[stepFamilyOccurrence(index, direction, family.occurrences.length)].event.id);
  const counterTarget = event.kind === "active-ingress" && event.startAt ? event.startAt : target;
  const info = relativeCalendarDiff(counterTarget, now);
  const displayTarget = event.kind === "active-ingress" && event.startAt ? event.startAt : target;
  const targetLabel = event.kind === "active-ingress" ? "Giriş: " : event.kind === "completed-retro" ? "Bitiş: " : event.startAt ? (state === "active" ? "Bitiş: " : "Başlangıç: ") : event.kind === "future-ingress" ? "Geçiş: " : "";
  const counterClass = event.category === "retro" && event.kind !== "completed-retro" ? "astro-countdown retro-countdown" : "astro-countdown";
  return <article className="astro-event" data-family={family.id} data-event-id={event.id} data-category={event.category} data-kind={event.kind}>
    <p className="astro-family-name">{family.name}</p>
    <div aria-live="polite" aria-atomic="true"><h3><span className="astro-event-icon" aria-hidden="true">{astroEventIcon(event.category, event.title)}</span>{naturalAstroTitle(event.title)}</h3><p className="astro-position">{event.position}</p><p>{targetLabel}<time dateTime={displayTarget.toISOString()}>{formatTurkishDateTime(displayTarget)}</time></p></div>
    <CounterDisplay parts={info.parts} direction={info.direction} className={counterClass} testId={`astro-counter-${event.id}`} target={counterTarget} now={now} footer={family.occurrences.length > 1 ? <div className="astro-family-navigation" role="group" aria-label={`${family.name} olay gezintisi`}><button type="button" aria-label={`${family.name}: önceki olay`} disabled={index === 0} onClick={() => select(-1)}>‹</button><span aria-live="polite">{index + 1} / {family.occurrences.length}</span><button type="button" aria-label={`${family.name}: sonraki olay`} disabled={index === family.occurrences.length - 1} onClick={() => select(1)}>›</button></div> : undefined} />

  </article>;
}

function TimeGroupCard({ group, totalCount, now, onToggle, onRename, onAdd, onDelete, onEditItem, onDeleteItem }: {
  group: TimeGroup;
  totalCount: number;
  now: Date;
  onToggle: () => void;
  onRename: () => void;
  onAdd: () => void;
  onDelete: () => void;
  onEditItem: (item: TimeEntry) => void;
  onDeleteItem: (item: TimeEntry) => void;
}) {
  const items = sortTimeEntries(group.items);
  return <article className="time-group-card" data-testid={`time-group-${group.id}`}>
    <div className="time-group-header">
      <button type="button" className="time-group-toggle" aria-expanded={!group.collapsed} onClick={onToggle}>
        <span className="group-chevron" aria-hidden="true">{group.collapsed ? "›" : "⌄"}</span>
        <span><strong>{group.title}</strong><small>{totalCount} kayıt</small></span>
      </button>
      <div className="group-icon-actions">
        <button type="button" onClick={onAdd} aria-label={`${group.title} grubuna zaman ekle`}>＋</button>
        <button type="button" onClick={onRename} aria-label={`${group.title} grup adını düzenle`}>✎</button>
        <button type="button" onClick={onDelete} aria-label={`${group.title} grubunu sil`}>🗑</button>
      </div>
    </div>
    {!group.collapsed && <div className="time-group-items">
      {items.map((item) => {
        const info = relativeCalendarDiff(localDate(item.date, item.time), now);
        return <section className={`time-group-item ${info.direction}`} key={item.id} data-testid={`group-time-${item.id}`}>
          <div className="group-item-top"><div><h3>{item.title}</h3><p>{formatStoredDate(item.date, item.time)}</p></div><CardIconActions onEdit={() => onEditItem(item)} onDelete={() => onDeleteItem(item)} /></div>
          <CounterDisplay parts={info.parts} direction={info.direction} className="duration group-duration" testId={`counter-${item.id}`} target={localDate(item.date, item.time)} now={now} />
        </section>;
      })}
      {items.length === 0 && <p className="empty-group-note">Bu grupta henüz zaman yok.</p>}
      <button type="button" className="add-group-time" onClick={onAdd}>＋ Yeni zaman ekle</button>
    </div>}
  </article>;
}

function CounterDisplay({ parts, direction, className = "", testId, target, now, footer }: { parts: ReturnType<typeof calendarDiff>; direction: CounterDirection; className?: string; testId?: string; target?: Date; now?: Date; footer?: ReactNode }) {
  const values = counterValues(parts);
  const labels = COUNTER_LABELS;
  return <div className={`counter-display ${direction} ${className}`.trim()} data-direction={direction} data-testid={testId} aria-label={`${values.join(" ")} tarih sayacı`}>
    <div className="counter-track" aria-hidden="true">{values.flatMap((value, index) => [
      <span className="counter-unit" data-counter-unit key={labels[index]}><strong className="counter-value">{String(value).padStart(2, "0")}</strong><small className="counter-label">{labels[index]}</small></span>,
      index < values.length - 1 ? <span className="counter-separator" data-counter-separator key={`${labels[index]}-separator`}>:</span> : null,
    ])}</div>{target && now && <DurationTotalsPopover target={target} now={now} />}{footer}
  </div>;
}

function RelativeCounter({ target, now, className = "" }: { target: Date; now: Date; className?: string }) {
  const { direction, parts } = relativeCalendarDiff(target, now);
  return <CounterDisplay parts={parts} direction={direction} className={className} target={target} now={now} />;
}

function IngressDetails({ ingress, now }: { ingress: NextIngress; now: Date }) {
  return <><p>Sonraki geçiş: <strong>{ingress.position.text}</strong></p><time dateTime={ingress.date.toISOString()}>{formatTurkishDateTime(ingress.date)}</time><RelativeCounter target={ingress.date} now={now} className="ingress-counter" /></>;
}

function ConfirmDeleteDialog({ group = false, onClose, onConfirm, retry }: { group?: boolean; retry: boolean; onClose: () => void; onConfirm: () => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, [onClose]);

  return <div className="modal-layer" role="presentation"><div className="confirm-box" role="alertdialog" aria-modal="true" aria-labelledby="delete-title" aria-describedby="delete-description"><div className="delete-mark" aria-hidden="true">⌫</div><h2 id="delete-title">{group ? "Grubu sil" : "Kaydı sil"}</h2><p id="delete-description">{group ? "Bu grup ve içindeki tüm zaman kayıtları kalıcı olarak silinecek. Devam etmek istiyor musun?" : "Bu kaydı silmek istediğine emin misin?"}</p><div className="confirm-actions"><button ref={cancelRef} className="secondary-button" onClick={onClose}>Vazgeç</button><button className="danger-button" onClick={onConfirm}>{retry ? RETRY_WRITE : group ? "Grubu sil" : "Sil"}</button></div></div></div>;
}

function CardIconActions({ onEdit, onConvert, onNatal, onDelete }: { onEdit: () => void; onConvert?: () => void; onNatal?: () => void; onDelete: () => void }) {
  return <div className="card-side-actions" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}><div className="card-icon-actions">{onNatal && <button type="button" className="natal-row-action" aria-label="Doğum haritasını aç" onClick={onNatal}><NatalChartIcon size={22} /></button>}<button type="button" aria-label="Kaydı düzenle" onClick={onEdit}><span aria-hidden="true">✎</span></button>{onConvert && <button type="button" aria-label="Gruba dönüştür" onClick={onConvert}><span aria-hidden="true">☷</span></button>}<button type="button" aria-label="Kaydı sil" onClick={onDelete}><span aria-hidden="true">🗑</span></button></div></div>;
}

function DurationTotalsPopover({ target, now }: { target: Date; now: Date }) {
  const totals = durationTotals(target, now);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 8, top: 8 });
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const format = (value: number) => new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 }).format(value);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const anchor = buttonRef.current?.getBoundingClientRect();
      if (!anchor) return;
      const popup = popoverRef.current?.getBoundingClientRect();
      const width = popup?.width ?? 126;
      const height = popup?.height ?? 92;
      const left = Math.min(window.innerWidth - width - 8, Math.max(8, anchor.right - width));
      const top = anchor.bottom + height + 8 <= window.innerHeight ? anchor.bottom + 5 : Math.max(8, anchor.top - height - 5);
      setPosition({ left, top });
    };
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node) && !popoverRef.current?.contains(event.target as Node)) setOpen(false);
    };
    place();
    const frame = window.requestAnimationFrame(place);
    document.addEventListener("pointerdown", closeOutside);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", closeOutside);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  return <div className="duration-total" ref={rootRef}>
    <button ref={buttonRef} type="button" aria-expanded={open} aria-label={`${format(totals.days)} toplam gün; ayrıntıları göster`} onClick={() => setOpen((value) => !value)}><strong>{format(totals.days)}</strong><small>toplam gün</small></button>
    {open && <div ref={popoverRef} className="duration-total-popover" role="tooltip" style={{ left: position.left, top: position.top }}>
      <span><strong>{format(totals.days)}</strong> gün</span><span><strong>{format(totals.months)}</strong> ay</span><span><strong>{format(totals.years)}</strong> yıl</span>
    </div>}
  </div>;
}

function FilterSelect({ label, value, onChange }: { label: string; value: DateRangeFilter; onChange: (value: DateRangeFilter) => void }) {
  return <label className="filter-select"><span className="sr-only">{label}</span><select aria-label={label} value={value} onChange={(event) => onChange(event.target.value as DateRangeFilter)}><option value="all">Tümü</option><option value="month">±1 Ay</option></select></label>;
}

function EmptyState({ text, hint }: { text: string; hint?: string }) {
  return <div className="empty-state"><span>＋</span><h3>{text}</h3>{hint && <p>{hint}</p>}</div>;
}

function Sheet({ title, subtitle, onClose, children }: { title: string; subtitle: string; onClose: () => void; children: React.ReactNode }) {
  const { writing, retry } = useContext(CollectionWriting);
  return <ModalLayer onClose={onClose}><section className="bottom-sheet" role="dialog" aria-modal="true" aria-label={title}><div className="sheet-handle" /><div className="sheet-header"><div><p>{subtitle}</p><h2>{title}</h2></div><button type="button" aria-label="Kapat" onClick={onClose}>×</button></div>
    <div inert={writing} aria-busy={writing && !retry}>{children}</div>
    {retry && <button type="button" className="primary-button" autoFocus onClick={retry}>{RETRY_WRITE}</button>}
  </section></ModalLayer>;
}

function TimeChoiceSheet({ onClose, onSingle, onGroup }: { onClose: () => void; onSingle: () => void; onGroup: () => void }) {
  return <Sheet title="Yeni zaman" subtitle="Kayıt türünü seç" onClose={onClose}><div className="time-choice-list"><button type="button" onClick={onSingle}><span aria-hidden="true">◷</span><strong>Tekil zaman</strong><small>Bağımsız bir tarih ve sayaç ekle</small></button><button type="button" onClick={onGroup}><span aria-hidden="true">☷</span><strong>Grup oluştur</strong><small>Tek başlık altında birden fazla zaman tut</small></button></div></Sheet>;
}

function TimeGroupSheet({ item, onClose, onSave }: { item?: TimeGroup; onClose: () => void; onSave: (value: { title: string; firstItem?: Omit<TimeEntry, "id"> }) => void }) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [itemTitle, setItemTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [error, setError] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) { setError("Grup adı zorunludur."); return; }
    if (!item && (!itemTitle.trim() || !date)) { setError("İlk zamanın adı ve tarihi zorunludur."); return; }
    if (!item && !isStoredDate(date)) { setError("Geçerli bir tarih girin (1–9999)."); return; }
    onSave({ title: title.trim(), ...(!item ? { firstItem: { title: itemTitle.trim(), date, time } } : {}) });
  }
  return <Sheet title={item ? "Grup adını düzenle" : "Grup oluştur"} subtitle={item ? `${item.items.length} kayıt` : "İlk zamanı da şimdi ekle"} onClose={onClose}><form className="sheet-form" onSubmit={submit}><label>Grup adı<input data-testid="group-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Örn. Ukrayna Tatili" autoFocus /></label>{!item && <fieldset className="first-time-fields"><legend>İlk zaman</legend><label>Zaman adı<input data-testid="group-time-title" value={itemTitle} onChange={(event) => setItemTitle(event.target.value)} placeholder="Örn. Uçuş" /></label><label>Tarih<input data-testid="group-time-date" type="date" min="0001-01-01" max="9999-12-31" value={date} onChange={(event) => setDate(event.target.value)} /></label><label>Saat <small>İsteğe bağlı</small><div className="time-field"><input data-testid="group-time-clock" type="time" value={time} onChange={(event) => setTime(event.target.value)} />{time && <button type="button" onClick={() => setTime("")}>Temizle</button>}</div></label></fieldset>}{error && <p className="form-error">{error}</p>}<button className="primary-button" type="submit">{item ? "Grup adını kaydet" : "Grubu oluştur"}</button></form></Sheet>;
}

function ConvertTimeToGroupSheet({ item, onClose, onSave }: { item: TimeEntry; onClose: () => void; onSave: (title: string) => void }) {
  const [title, setTitle] = useState(item.title);
  const [error, setError] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) { setError("Grup adı zorunludur."); return; }
    onSave(title.trim());
  }
  return <Sheet title="Gruba dönüştür" subtitle="Mevcut kayıt ilk alt zaman olarak korunacak" onClose={onClose}><form className="sheet-form" onSubmit={submit}><div className="convert-time-preview"><strong>{item.title}</strong><span>{formatStoredDate(item.date, item.time)}</span></div><label>Grup adı<input data-testid="convert-group-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Örn. Ukrayna Tatili" autoFocus /></label>{error && <p className="form-error">{error}</p>}<button className="primary-button" type="submit">Gruba dönüştür</button></form></Sheet>;
}

function TimeSheet({ item, onClose, onSave }: { item?: TimeEntry; onClose: () => void; onSave: (item: Omit<TimeEntry, "id"> & { id?: string }) => void }) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [date, setDate] = useState(item?.date ?? "");
  const [time, setTime] = useState(item?.time ?? "");
  const [error, setError] = useState("");
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !date) { setError("Kayıt adı ve tarih zorunludur."); return; }
    if (!isStoredDate(date)) { setError("Geçerli bir tarih girin (1–9999)."); return; }
    onSave({ id: item?.id, title: title.trim(), date, time });
  }
  return <Sheet title={item ? "Zamanı düzenle" : "Yeni zaman"} subtitle={item ? "Bilgileri güncelle" : "Önemli bir an ekle"} onClose={onClose}><form className="sheet-form" onSubmit={submit}><label>Kayıt adı<input data-testid="time-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Örn. Yıl dönümü" autoFocus /></label><label>Tarih<input data-testid="time-date" type="date" min="0001-01-01" max="9999-12-31" value={date} onChange={(e) => setDate(e.target.value)} /></label><label>Saat <small>İsteğe bağlı</small><div className="time-field"><input data-testid="time-clock" type="time" value={time} onChange={(e) => setTime(e.target.value)} />{time && <button type="button" onClick={() => setTime("")}>Temizle</button>}</div></label>{error && <p className="form-error">{error}</p>}<button className="primary-button" type="submit">{item ? "Değişiklikleri kaydet" : "Zamanı kaydet"}</button></form></Sheet>;
}

function BirthdaySheet({ item, onClose, onSave }: { item?: Birthday; onClose: () => void; onSave: (item: Omit<Birthday, "id"> & { id?: string }) => void }) {
  const [name, setName] = useState(item?.name ?? "");
  const [day, setDay] = useState(String(item?.day ?? ""));
  const [month, setMonth] = useState(String(item?.month ?? ""));
  const [year, setYear] = useState(String(item?.year ?? ""));
  const [birthTime, setBirthTime] = useState(item?.birthTime ?? "");
  const [birthPlace, setBirthPlace] = useState(item?.birthPlace ?? "");
  // Undefined leaves stored location metadata untouched. Null clears it after a text edit.
  const [resolvedPlace, setResolvedPlace] = useState<LocationSearchResult | null>();
  const resolvedZone = resolvedPlace === undefined ? item?.birthTimeZoneId : resolvedPlace?.timezone;
  const [placeResults, setPlaceResults] = useState<LocationSearchResult[]>([]);
  const [placeStatus, setPlaceStatus] = useState("");
  const [placeSearching, setPlaceSearching] = useState(false);
  const [error, setError] = useState("");
  const placeSearchAbortRef = useRef<AbortController | null>(null);
  useEffect(() => () => placeSearchAbortRef.current?.abort(), []);
  const parsedMonth = Number(month);
  const parsedYear = year.trim() === "" ? 2000 : Number(year);
  const dynamicMax = Number.isInteger(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12 && Number.isInteger(parsedYear) && parsedYear >= 1 && parsedYear <= 9999
    ? daysInMonth(parsedYear, parsedMonth - 1)
    : 31;
  async function findBirthPlace() {
    if (birthPlace.trim().length < 2) { setPlaceStatus("Aramak için en az iki karakter girin."); return; }
    placeSearchAbortRef.current?.abort();
    const controller = new AbortController();
    placeSearchAbortRef.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 12_000);
    setPlaceSearching(true); setPlaceStatus(""); setPlaceResults([]);
    try {
      const results = await searchLocations(birthPlace, fetch, { signal: controller.signal });
      if (placeSearchAbortRef.current !== controller) return;
      setPlaceResults(results);
      if (!results.length) setPlaceStatus("Yer bulunamadı.");
    } catch (reason) {
      if (placeSearchAbortRef.current === controller) setPlaceStatus(reason instanceof Error ? reason.message : "Yer aranamadı.");
    } finally {
      window.clearTimeout(timeout);
      if (placeSearchAbortRef.current === controller) {
        placeSearchAbortRef.current = null;
        setPlaceSearching(false);
      }
    }
  }
  function chooseBirthPlace(result: LocationSearchResult) {
    if (!result.timezone) { setPlaceStatus("Bu yer için saat dilimi çözülemedi."); return; }
    const displayName = [result.name, result.region, result.country].filter(Boolean).join(", ");
    setBirthPlace(displayName); setResolvedPlace(result); setPlaceResults([]); setPlaceStatus("");
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!name.trim()) { setError("Kişinin adı zorunludur."); return; }
    if (Array.from(e.currentTarget.elements).some(field => field instanceof HTMLInputElement && field.validity.badInput)) {
      setError("Tarih veya saat girişini tamamlayın.");
      return;
    }
    const validation = validateBirthdayDate({ day, month, year });
    if (!validation.valid) { setError(validation.reason === "year" ? "Yıl 1 ile 9999 arasında olmalıdır." : "Seçilen ay için geçerli bir gün girin."); return; }
    onSave({
      id: item?.id,
      name: name.trim(),
      day: validation.day,
      month: validation.month,
      year: validation.year,
      birthTime: birthTime || undefined,
      birthPlace: birthPlace.trim() || undefined,
      ...(resolvedPlace === undefined ? {} : {
        birthLatitude: resolvedPlace?.latitude,
        birthLongitude: resolvedPlace?.longitude,
        birthTimeZoneId: resolvedPlace?.timezone,
        placeDisplayName: resolvedPlace ? birthPlace.trim() : undefined,
        birthPlaceResolvedAt: resolvedPlace ? new Date().toISOString() : undefined,
        birthPlaceResolutionVersion: resolvedPlace ? 1 : undefined,
      }),
    });
  }
  return <Sheet title={item ? "Doğum gününü düzenle" : "Doğum günü ekle"} subtitle="Hatırlamak istediğin kişi" onClose={onClose}><form className="sheet-form" onSubmit={submit} noValidate><label>Kişinin adı<input data-testid="birthday-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Örn. Deniz" autoFocus /></label><div className="date-grid"><label>Gün<input data-testid="birthday-day" type="number" min="1" max={dynamicMax} step="1" value={day} onChange={(e) => setDay(e.target.value)} placeholder="12" /></label><label>Ay<select data-testid="birthday-month" value={month} onChange={(e) => setMonth(e.target.value)}><option value="">Seç</option>{MONTHS.map((name, index) => <option value={index + 1} key={name}>{name}</option>)}</select></label></div><label>Doğum yılı <small>İsteğe bağlı</small><input data-testid="birthday-year" type="number" min="1" max="9999" step="1" value={year} onChange={(e) => setYear(e.target.value)} placeholder="Bilinmiyorsa boş bırak" /></label><label>Doğum saati <small>İsteğe bağlı</small><div className="time-field"><input data-testid="birthday-time" type="time" step="60" value={birthTime} onChange={(e) => setBirthTime(e.target.value)} />{birthTime && <button type="button" onClick={() => setBirthTime("")}>Temizle</button>}</div></label><div className="birth-place-field"><label>Doğum yeri <small>İsteğe bağlı</small><input data-testid="birthday-place" value={birthPlace} onChange={(event) => { placeSearchAbortRef.current?.abort(); placeSearchAbortRef.current = null; setPlaceSearching(false); setBirthPlace(event.target.value); setResolvedPlace(null); setPlaceResults([]); setPlaceStatus(""); }} placeholder="Örn. Fatih, İstanbul" /></label><LocationAttribution search /><button type="button" className="birth-place-search" disabled={placeSearching || birthPlace.trim().length < 2} onClick={() => void findBirthPlace()}>{placeSearching ? "Aranıyor…" : "Yeri ara"}</button>{resolvedZone && <p className="birth-place-resolved">✓ Koordinat ve tarihsel saat dilimi hazır · {resolvedZone}</p>}{placeStatus && <p className="form-error">{placeStatus}</p>}{placeResults.length > 0 && <div className="birth-place-results" role="listbox" aria-label="Doğum yeri sonuçları">{placeResults.map((result) => <button type="button" role="option" aria-selected="false" key={result.geonameId} onClick={() => chooseBirthPlace(result)}><strong>{result.name}</strong><small>{[result.region, result.country].filter(Boolean).join(", ")} · {result.timezone ?? "Saat dilimi yok"}</small></button>)}</div>}</div>{error && <p className="form-error">{error}</p>}<button className="primary-button" type="submit">{item ? "Değişiklikleri kaydet" : "Doğum gününü kaydet"}</button></form></Sheet>;
}

function ContactSheet({ mode, birthdays, onClose, onImport, onSync }: { mode: "import" | "sync"; birthdays: Birthday[]; onClose: () => void; onImport: (items: NativeBirthdayContact[], syncedAt: string) => void; onSync: (preview: ContactSyncPreview, syncedAt: string) => void }) {
  const [contacts, setContacts] = useState<NativeBirthdayContact[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [status, setStatus] = useState<"loading" | "web" | "ready" | "empty" | "denied" | "error">("loading");
  const [canOpenSettings, setCanOpenSettings] = useState(false);

  const loadContacts = useCallback(async () => {
    if (!isNativeAndroid()) { setStatus("web"); return; }
    setStatus("loading");
    try {
      const result = await readNativeBirthdayContacts();
      if (result.permission !== "granted") {
        setCanOpenSettings(Boolean(result.canOpenSettings));
        setStatus("denied");
        return;
      }
      setContacts(result.contacts);
      setSelected([]);
      setStatus(result.contacts.length ? "ready" : "empty");
    } catch {
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadContacts(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadContacts]);
  const isExisting = (contact: NativeBirthdayContact) => birthdays.some((item) =>
    (item.source === "contacts" && item.contactId === contact.id)
    || (item.name.toLocaleLowerCase("tr-TR") === contact.name.toLocaleLowerCase("tr-TR") && item.day === contact.day && item.month === contact.month && item.year === contact.year));
  const chosen = contacts.filter((item) => selected.includes(item.id) && !isExisting(item));
  const preview = useMemo(() => buildContactSyncPreview(birthdays, contacts), [birthdays, contacts]);
  const subtitle = status === "ready" ? `${contacts.length} doğum günü bulundu` : "Yalnızca bu cihazda işlenir";
  const syncedAt = () => new Date().toISOString();

  return <Sheet title={mode === "sync" ? "Rehberi güncelle" : "Rehberden aktar"} subtitle={subtitle} onClose={onClose}>
    {status === "loading" && <div className="contact-state" role="status">Telefon rehberi okunuyor…</div>}
    {status === "web" && <div className="contact-note"><span>i</span><p>Rehber aktarımı Android uygulamasında kullanılabilir.</p></div>}
    {status === "denied" && <div className="contact-state"><strong>Rehber izni verilmedi.</strong><p>Doğum günü bulunan kişileri seçebilmek için yalnızca okuma izni gerekir.</p><div className="contact-state-actions"><button className="secondary-button" onClick={() => void loadContacts()}>Tekrar dene</button>{canOpenSettings && <button className="primary-button" onClick={() => void openNativeAppSettings()}>Ayarları aç</button>}</div></div>}
    {status === "empty" && <div className="contact-state"><strong>Doğum günü bilgisi bulunan kişi yok.</strong><p>Rehber kayıtlarına doğum günü ekledikten sonra yeniden deneyebilirsin.</p></div>}
    {status === "error" && <div className="contact-state"><strong>Rehber okunamadı.</strong><p>Sahte kişi oluşturulmadı. Daha sonra yeniden deneyebilirsin.</p><button className="secondary-button" onClick={() => void loadContacts()}>Yeniden dene</button></div>}
    {status === "ready" && mode === "import" && <><div className="contact-list">{contacts.map((contact) => { const existing = isExisting(contact); return <label className={`contact-row ${existing ? "disabled" : ""}`} key={contact.id}><input type="checkbox" checked={!existing && selected.includes(contact.id)} disabled={existing} onChange={(e) => setSelected((items) => e.target.checked ? [...items, contact.id] : items.filter((id) => id !== contact.id))} /><span className="checkmark">✓</span><span className="avatar small">{contact.name[0]}</span><span><strong>{contact.name}</strong><small>{contact.day} {MONTHS[contact.month - 1]}{contact.year ? ` ${contact.year}` : ""}</small></span>{existing && <em>Zaten eklendi</em>}</label>; })}</div><div className="sheet-footer"><span>{chosen.length} kişi seçildi</span><button className="primary-button" disabled={!chosen.length} onClick={() => onImport(chosen, syncedAt())}>Seçilenleri aktar</button></div></>}
    {status === "ready" && mode === "sync" && <ContactSyncPreviewView preview={preview} onConfirm={() => onSync(preview, syncedAt())} />}
  </Sheet>;
}

function ContactSyncPreviewView({ preview, onConfirm }: { preview: ContactSyncPreview; onConfirm: () => void }) {
  return <div className="contact-sync-preview">
    <div className="sync-summary"><span><strong>{preview.added.length}</strong> Yeni</span><span><strong>{preview.changed.length}</strong> Değişen</span><span><strong>{preview.unchanged.length}</strong> Aynı</span><span><strong>{preview.missing.length}</strong> Bulunamadı</span></div>
    {preview.added.length > 0 && <section><h3>Yeni kişiler</h3>{preview.added.map((item) => <p key={item.id}><strong>{item.name}</strong><span>{item.day} {MONTHS[item.month - 1]}{item.year ? ` ${item.year}` : ""}</span></p>)}</section>}
    {preview.changed.length > 0 && <section><h3>Değişen kişiler</h3>{preview.changed.map(({ current, contact, changedFields }) => <p key={current.id}><strong>{contact.name}</strong><span>{changedFields.includes("birthday") ? `${current.importedBirthday ?? contactBirthdayValue(current)} → ${contactBirthdayValue(contact)}` : `${current.importedName ?? current.name} → ${contact.name}`}{current.userModified ? " · Uygulamadaki düzenleme korunacak" : ""}</span></p>)}</section>}
    {preview.missing.length > 0 && <section><h3>Rehberde artık bulunmuyor</h3>{preview.missing.map((item) => <p key={item.id}><strong>{item.name}</strong><span>Otomatik silinmeyecek</span></p>)}</section>}
    {preview.added.length === 0 && preview.changed.length === 0 && preview.missing.length === 0 && <div className="contact-state"><strong>Rehber güncel.</strong><p>Uygulanacak değişiklik bulunmuyor.</p></div>}
    <div className="sheet-footer"><span>Değişiklikler onaydan sonra uygulanır; kişisel düzenlemeler korunur.</span><button className="primary-button" onClick={onConfirm}>Güncellemeyi uygula</button></div>
  </div>;
}

const NOTIFICATION_LABELS: Record<NotificationCategory, string> = {
  birthdays: "Doğum Günleri", times: "Zamanlar", holidays: "Resmî Tatiller", newMoon: "Yeniay", fullMoon: "Dolunay",
  retroStarts: "Retro Başlangıçları", retroEnds: "Retro Bitişleri", ingresses: "Burç Geçişleri", eclipses: "Tutulmalar", seasons: "Ekinoks ve Gündönümleri",
};
const OFFSET_LABELS: Record<NotificationOffset, string> = { event: "Olay günü", day: "1 gün önce", week: "1 hafta önce" };

function SettingsSwitch({ id, label, checked, disabled = false, onChange }: { id: string; label: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return <label className={`settings-switch ${disabled ? "disabled" : ""}`} htmlFor={id}><span>{label}</span><input id={id} type="checkbox" role="switch" aria-label={label} checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} /><i /></label>;
}

function TimingEditor({ category, preferences, disabled, onOffsetChange, onHourChange }: { category: TimedNotificationCategory; preferences: NotificationPreferences; disabled: boolean; onOffsetChange: (category: TimedNotificationCategory, offset: NotificationOffset, enabled: boolean) => void; onHourChange: (category: TimedNotificationCategory, hour: string) => void }) {
  return <div className="timing-editor" aria-label={`${NOTIFICATION_LABELS[category]} bildirim zamanları`}>
    <span>Bildirim zamanları</span><div>{(["event", "day", "week"] as NotificationOffset[]).map((offset) => <label key={offset}><input type="checkbox" checked={preferences.offsets[category].includes(offset)} disabled={disabled} onChange={(event) => onOffsetChange(category, offset, event.target.checked)} /><span>{OFFSET_LABELS[offset]}</span></label>)}</div>
    <label className="notification-hour"><span>{category === "times" ? "Saati olmayan kayıtlar" : "Bildirim saati"}</span><input type="time" value={preferences.hours[category]} disabled={disabled} onChange={(event) => onHourChange(category, event.target.value)} /></label>
  </div>;
}

function NotificationSettings({ preferences, permissionDenied, onMasterChange, onCategoryChange, onOffsetChange, onHourChange, onOpenSettings }: { preferences: NotificationPreferences; permissionDenied: boolean; onMasterChange: (enabled: boolean) => void; onCategoryChange: (category: NotificationCategory, enabled: boolean) => void; onOffsetChange: (category: TimedNotificationCategory, offset: NotificationOffset, enabled: boolean) => void; onHourChange: (category: TimedNotificationCategory, hour: string) => void; onOpenSettings: () => void }) {
  return <section className="settings-card notification-settings" aria-labelledby="notification-settings-title">
    <div className="settings-section-head"><div><h3 id="notification-settings-title">Bildirimler</h3><p>Hatırlatmalar yalnızca bu cihazda planlanır.</p></div><SettingsSwitch id="notifications-master" label="Tüm Bildirimler" checked={preferences.master} onChange={onMasterChange} /></div>
    {permissionDenied && <div className="permission-note"><span>Bildirim izni kapalı.</span><button type="button" onClick={onOpenSettings}>Ayarları aç</button></div>}
    <div className="notification-list">{NOTIFICATION_CATEGORIES.map((category) => <div className="notification-row" key={category}><SettingsSwitch id={`notification-${category}`} label={NOTIFICATION_LABELS[category]} checked={preferences.categories[category]} disabled={!preferences.master} onChange={(enabled) => onCategoryChange(category, enabled)} />{(category === "birthdays" || category === "times" || category === "holidays") && <TimingEditor category={category} preferences={preferences} disabled={!preferences.master || !preferences.categories[category]} onOffsetChange={onOffsetChange} onHourChange={onHourChange} />}</div>)}</div>
  </section>;
}

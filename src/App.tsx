import { Suspense, lazy, useEffect, useLayoutEffect, useState } from "react";
import { type AnalyzeRequest, onOpenAnalyze } from "./services/analyzeNav";
import { type DrillRequest, onOpenDrill } from "./services/drillNav";
import { setOpened } from "./services/practising";
import { onOpenTab } from "./services/tabNav";
import { type TrainerRequest, onOpenTrainer } from "./services/trainerNav";
import { SmartCubeProvider } from "./hooks/useSmartCube";
import { CubeLookProvider } from "./hooks/useCubeLook";
import { usePractising } from "./hooks/usePractising";
import { usePageHistory } from "./hooks/usePageHistory";
import { useWakeLock } from "./hooks/useWakeLock";
import { useSharedSolve } from "./hooks/useSharedSolve";
import { type TrainerEntry, entryOf, setTrainerEntry } from "./services/trainerEntry";
import { AppLogo } from "./components/AppLogo";
import { CubeBar } from "./components/CubeBar";
import { CubeStatus } from "./components/CubeStatus";
import { HeaderOffer, useOffer } from "./components/HeaderOffer";
import { PageBoundary, lazyPage, loadAhead } from "./components/LazyPage";
import { loadSolveAnalysis } from "./components/LazySolveAnalysis";
import { loadStatsChart } from "./components/LazyStatsChart";
import { NavBar, type NavItem } from "./components/NavBar";
import { SettingsMenu } from "./components/SettingsMenu";

// Lazy-loaded per tab: Training/Attack pull in the (large) OLL/PLL/F2L JSON
// data via algorithmStore, which Solve never needs — code-splitting here
// keeps the default "land on Solve" bundle small.
const SolvePage = lazyPage(() => import("./pages/SolvePage"));
const CoachPage = lazyPage(() => import("./pages/CoachPage"));
const CheckupPage = lazyPage(() => import("./pages/CheckupPage"));
const TrainingPage = lazyPage(() => import("./pages/TrainingPage"));
const AttackPage = lazyPage(() => import("./pages/AttackPage"));
const LookaheadPage = lazyPage(() => import("./pages/LookaheadPage"));
const TrainersPage = lazyPage(() => import("./pages/TrainersPage"));
const BldTrainerPage = lazyPage(() => import("./pages/BldTrainerPage"));
const VersusPage = lazyPage(() => import("./pages/VersusPage"));
const AnalyzePage = lazyPage(() => import("./pages/AnalyzePage"));
const CaseStatsPage = lazyPage(() => import("./pages/CaseStatsPage"));
const AcademyPage = lazyPage(() => import("./pages/AcademyPage"));
const SettingsPage = lazyPage(() => import("./pages/SettingsPage"));
const DebugPage = lazyPage(() => import("./pages/DebugPage"));
// The read-only preview a share link opens (#s=…) — loaded only when there is one.
const SharedSolveView = lazy(() => import("./components/SharedSolveView"));
// What stands between two blocks of the coach's session, over any page.
const SessionMoment = lazy(() => import("./components/coach/SessionMoment"));

type Page = "solve" | "coach" | "checkup" | "training" | "attack" | "trainer" | "lookahead" | "bld" | "versus" | "analyze" | "stats" | "academy" | "settings" | "debug";
/** The trainer page is entered as "cross" or as "steps" (services/trainerEntry). */
type Tab = Exclude<Page, "trainer"> | TrainerEntry;

/** Every day. */
const MAIN: NavItem<Tab>[] = [
  { id: "solve", label: "Solve" },
  { id: "coach", label: "Coach" },
  { id: "cross", label: "Cross" },
  { id: "lookahead", label: "Lookahead" },
];
/** Now and then: practice first. */
const MORE: NavItem<Tab>[] = [
  { id: "training", label: "Algorithms", hint: "Learn OLL, PLL and other sets" },
  { id: "steps", label: "Steps", hint: "F2L, last layer, Roux and ZZ, one step at a time" },
  { id: "attack", label: "Time attack", hint: "A whole set of algorithms against the clock" },
  { id: "stats", label: "My cases", hint: "Your algorithms for each case, and your times" },
  { id: "analyze", label: "Analyze a scramble", hint: "Good solutions for any scramble" },
  { id: "bld", label: "Blindfolded", hint: "Letters, memo and algorithms" },
  { id: "versus", label: "Versus", hint: "Race someone, each with a cube" },
  { id: "academy", label: "Academy", hint: "Guides from the first layer on" },
];
const isTab = (name: unknown): name is Tab => name === "settings" || name === "debug" || name === "checkup" || [...MAIN, ...MORE].some((i) => i.id === name);
/** Pages with a "Connect cube" of their own. */
const OWN_CONNECT: readonly Tab[] = ["cross", "steps", "lookahead", "checkup"];
/** Pages that are for turning a cube, and leave connecting it to the header. */
const NEED_CUBE: readonly Tab[] = ["solve", "training", "attack", "bld", "debug"];

/** The site's header; gone while a block of the coach is practised, whose own line has the way out (components/practice/SessionLine). */
function Header({ tab, onSelect }: { tab: Tab; onSelect: (t: Tab) => void }) {
  if (usePractising()) return null;
  return (
    <header className="sticky top-0 z-50 flex h-16 items-center gap-1 bg-gray-950/95 px-2 backdrop-blur-xl sm:gap-3 sm:px-6">
      <AppLogo className="hidden size-10 shrink-0 md:block" />
      {/* On a phone the pages scroll sideways. */}
      <div className="nav-scroll min-w-0 flex-1 overflow-x-auto px-1 py-1">
        <NavBar main={MAIN} more={MORE} tab={tab === "checkup" ? "coach" : tab} onSelect={onSelect} />
      </div>
      <HeaderEnd tab={tab} onSelect={onSelect} />
    </header>
  );
}

/** The header's right end. Its own component: what the app has to say depends on the cube, whose provider is in App. */
function HeaderEnd({ tab, onSelect }: { tab: Tab; onSelect: (t: Tab) => void }) {
  const offer = useOffer();
  return (
    <>
      <div className="hidden md:block">{offer && <HeaderOffer open={offer} />}</div>
      <CubeStatus quiet={!NEED_CUBE.includes(tab)} />
      <SettingsMenu tab={tab} offer={offer} onSelect={onSelect} />
    </>
  );
}

export default function App() {
  // A trainer on one case (a solve's cross…).
  const [trainerRequest, setTrainerRequest] = useState<TrainerRequest | null>(null);
  const [drillRequest, setDrillRequest] = useState<DrillRequest | null>(null);
  const [tab, setTab] = usePageHistory<Tab>("solve", isTab, (t) => {
    // what it was last opened for is over
    setOpened(null);
    setDrillRequest(null);
    setTrainerRequest(null);
    if (t === "cross" || t === "steps") setTrainerEntry(t);
  });
  // the top of the new page, however far down the last one was read
  useLayoutEffect(() => void window.scrollTo(0, 0), [tab]);
  // Analyze a scramble from anywhere (a solve's analysis…): switch to the tab with it filled in.
  const [analyzeRequest, setAnalyzeRequest] = useState<AnalyzeRequest | null>(null);
  useEffect(
    () =>
      onOpenAnalyze((r) => {
        setAnalyzeRequest(r);
        setTab("analyze");
      }),
    []
  );
  // Drill one case's algorithm from anywhere (a solve's case, the case stats): switch to Algorithms on it.
  useEffect(
    () =>
      onOpenDrill((r) => {
        // the page first: opening it ends the request before
        setTab("training");
        setDrillRequest(r);
      }),
    []
  );
  useEffect(() => onOpenTab((t) => setTab((t === "trainer" ? "cross" : t) as Tab)), [setTab]);
  useEffect(
    () =>
      onOpenTrainer((r) => {
        // the page first: opening it ends the request before
        setTab(entryOf(r.type));
        setTrainerRequest(r);
      }),
    []
  );
  // The pages of every day, so that they open at once and don't need the server any more.
  useEffect(() => loadAhead([SolvePage, TrainersPage, LookaheadPage, CoachPage, TrainingPage, loadSolveAnalysis, loadStatsChart, { load: () => import("./services/dbBackup") }]), []);
  // today's plan, before anybody asks for it: one coach, the same on every page
  useEffect(() => {
    let stop = () => {};
    let gone = false;
    void import("./services/planAhead").then((m) => {
      if (!gone) stop = m.planAhead();
    }, () => undefined);
    return () => {
      gone = true;
      stop();
    };
  }, []);
  useWakeLock();
  const { state: sharedSolve, close: closeSharedSolve } = useSharedSolve();

  return (
    <SmartCubeProvider>
      <CubeLookProvider>
      <div className="app-bg min-h-screen flex flex-col">
        <Header tab={tab} onSelect={setTab} />
        <CubeBar ownError={OWN_CONNECT.includes(tab)} />
        <PageBoundary page={tab}>
        <Suspense fallback={null}>
          {tab === "solve" && <SolvePage />}
          {tab === "coach" && <CoachPage />}
          {tab === "checkup" && <CheckupPage />}
          {tab === "training" && <TrainingPage request={drillRequest} />}
          {tab === "attack" && <AttackPage />}
          {(tab === "cross" || tab === "steps") && <TrainersPage key={tab} request={trainerRequest} />}
          {tab === "lookahead" && <LookaheadPage />}
          {tab === "bld" && <BldTrainerPage />}
          {tab === "versus" && <VersusPage />}
          {tab === "analyze" && <AnalyzePage request={analyzeRequest} />}
          {tab === "stats" && <CaseStatsPage />}
          {tab === "academy" && <AcademyPage />}
          {tab === "settings" && <SettingsPage />}
          {tab === "debug" && <DebugPage />}
        </Suspense>
        </PageBoundary>

        <Suspense fallback={null}>
          <SessionMoment />
        </Suspense>
        {sharedSolve && (
          <Suspense fallback={null}>
            <SharedSolveView state={sharedSolve} onClose={closeSharedSolve} />
          </Suspense>
        )}

      </div>
      </CubeLookProvider>
    </SmartCubeProvider>
  );
}

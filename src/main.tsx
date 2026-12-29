import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import App from "./App";
import { prepareScrambles } from "./services/scrambleQueue";
import { StorageNotice } from "./components/StorageNotice";
import { storageReady } from "./services/db";
import { healStageBoundaries } from "./services/stageHeal";
import { migrateAlgorithmStorage } from "./services/algGroupRegistry";
import { prewarmPairSolvers } from "./services/pairEfficiencySolver";

// Built-in algorithm sets became read-only (stable ids): move stored progress over, once, before anything reads it.
migrateAlgorithmStorage();

// Start the solver worker right away (its tables take a moment) and keep a scramble ready.
prepareScrambles();
// The F2L pair solvers (per-pair move efficiency in the solve analysis): built in the worker once the app is idle.
setTimeout(() => {
  const warm = () => void prewarmPairSolvers();
  if ("requestIdleCallback" in window) requestIdleCallback(warm, { timeout: 5000 });
  else warm();
}, 6000);
// The step practised last: its tables, once the page stands.
setTimeout(() => void import("./services/stepAhead").then((m) => m.prepareStep(), () => undefined), 500);

// The history (IndexedDB) is in memory before anything reads it; this never fails, at worst it falls back to localStorage.
void storageReady().then(() => {
  createRoot(document.getElementById("app")!).render(
    <StrictMode>
      <App />
      <StorageNotice />
    </StrictMode>
  );
  // Older solves' CFOP / LBL stages with the current detection — once, in the background.
  setTimeout(() => void healStageBoundaries().catch(() => undefined), 4000);
  // The algorithms the solves show: read between the solves, and chosen in the sets.
  setTimeout(() => void import("./services/myAlgs").then((m) => m.startMyAlgs(), () => undefined), 8000);
  // The copy on GitHub, for whoever has connected it (Settings).
  setTimeout(() => void import("./services/githubSave").then((m) => m.startSaving(), () => undefined), 10_000);
});

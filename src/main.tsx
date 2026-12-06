import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import App from "./App";
import { prepareScrambles } from "./services/scrambleQueue";
import { healStageBoundaries } from "./services/stageHeal";
import { migrateAlgorithmStorage } from "./services/algGroupRegistry";
import { prewarmPairSolvers } from "./services/pairEfficiencySolver";

// Built-in algorithm sets became read-only (stable ids): move stored progress over, once, before anything reads it.
migrateAlgorithmStorage();

// Start the solver worker right away (its tables take a moment) and keep a scramble ready.
prepareScrambles();
// Older solves' CFOP / LBL stages with the current detection — once, in the background.
setTimeout(() => void healStageBoundaries().catch(() => undefined), 4000);
// The F2L pair solvers (per-pair move efficiency in the solve analysis): built in the worker once the app is idle.
setTimeout(() => {
  const warm = () => void prewarmPairSolvers();
  if ("requestIdleCallback" in window) requestIdleCallback(warm, { timeout: 5000 });
  else warm();
}, 6000);

createRoot(document.getElementById("app")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

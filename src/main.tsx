import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { reportError } from "./io/errors";
import "./styles/base.css";

window.addEventListener("unhandledrejection", (e) => reportError(e.reason));
window.addEventListener("error", (e) => reportError(e.error ?? e.message));

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

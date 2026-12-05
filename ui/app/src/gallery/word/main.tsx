// The dev-only page of the Word preview: word.html loads it, and Vite's build never does. Each sample of
// @clauseo/components/docx/samples.ts, or any .docx chosen from the computer, in the preview at a pane's width or
// expanded, over a pretend review path that logs what it would decide. A query such as
// ?sample=notice&width=560&theme=night&lang=hi sets the first look, for screenshots.
import "../gallery.css";
import { startDisplay, whenWordsReady } from "@clauseo/components/lib/display.ts";
import { PartsRoot } from "@clauseo/components/ui/root.tsx";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { displayFromQuery } from "../query.ts";
import { WordPage } from "./page.tsx";

startDisplay(displayFromQuery(globalThis.location.search));

const container = document.getElementById("root");
if (container === null) throw new Error("word.html has no #root element");

whenWordsReady(() =>
  createRoot(container).render(
    <StrictMode>
      <PartsRoot>
        <WordPage />
      </PartsRoot>
    </StrictMode>,
  ),
);

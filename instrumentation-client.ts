// Runs before any application frontend code. Installing the survey HTML
// sanitizer here makes the guarantee global: every SurveyModel created in the
// browser is covered without each rendering site having to opt in.
import "@/lib/survey-features/safe-html";
import { keepShownPageTree } from "@/lib/survey-features/survey-design/use-cases/keep-shown-page";

// Here, before the router adds its own listener: see `keepShownPageTree`.
window.addEventListener("popstate", keepShownPageTree, true);

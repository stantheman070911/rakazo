import { callAutoLanguagePreference } from "@stewie/core";
import { createStoredPreference } from "../preferences/stored-preference";

export const callAutoLanguage = createStoredPreference(callAutoLanguagePreference);

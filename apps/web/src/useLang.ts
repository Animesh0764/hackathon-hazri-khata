import { useContext } from "react";
import { LangContext } from "./i18n";

export function useLang() {
  return useContext(LangContext);
}

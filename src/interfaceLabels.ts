import labels from "./interfaceLabels.txt?raw";
import { useWorkspacePreferences } from "./WorkspacePreferences";

const english = new Map(labels.trim().split("\n").map(line => {
  const separator = line.indexOf("|");
  return [line.slice(0, separator), line.slice(separator + 1)];
}));

export function useLocalizedLabels() {
  const {language} = useWorkspacePreferences();
  return (label: string) => language === "en" ? english.get(label) ?? label : label;
}

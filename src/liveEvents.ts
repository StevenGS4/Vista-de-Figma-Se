import { useEffect, useState, useSyncExternalStore } from "react";
import { liveEventsUrl, transferApi } from "./api";

const topics = ["records", "transfers", "loans", "notices", "users", "catalog", "activity", "disposals", "settings"] as const;
type Topic = typeof topics[number];
const revisions = new Map<Topic, number>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useLiveRevision(...selected: Topic[]) {
  return useSyncExternalStore(subscribe, () =>
    selected.reduce((revision, topic) => revision + (revisions.get(topic) ?? 0), 0));
}

export function useLiveConnection(userId?: string) {
  useEffect(() => {
    if (!userId) return;
    const stream = new EventSource(liveEventsUrl, { withCredentials: true });
    const pending = new Set<Topic>();
    let scheduled: number | undefined;
    const queue = (changed: Topic[]) => {
      changed.forEach(topic => pending.add(topic));
      if (scheduled !== undefined) return;
      scheduled = window.setTimeout(() => {
        scheduled = undefined;
        pending.forEach(topic => revisions.set(topic, (revisions.get(topic) ?? 0) + 1));
        pending.clear();
        listeners.forEach(listener => listener());
      }, 100);
    };
    stream.addEventListener("ready", () => queue([...topics]));
    stream.addEventListener("change", event => {
      try {
        const changed: unknown = JSON.parse(event.data);
        if (Array.isArray(changed)) queue(topics.filter(topic => changed.includes(topic)));
      } catch (error) {
        console.warn("No se pudo leer la actualización en vivo.", error);
      }
    });
    return () => {
      stream.close();
      window.clearTimeout(scheduled);
    };
  }, [userId]);
}

export function useLoanTestMode() {
  const revision = useLiveRevision("settings");
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    let sequence = 0;
    const refresh = () => {
      const request = ++sequence;
      transferApi.settings().then(({testMode}) => {
        if (active && request === sequence) setEnabled(testMode === true);
      }).catch(() => { if (active && request === sequence) setEnabled(false); });
    };
    refresh();
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => { active = false; window.removeEventListener("focus", refresh); window.clearInterval(timer); };
  }, [revision]);
  return enabled;
}

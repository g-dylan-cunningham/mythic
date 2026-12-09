"use client";

import { createContext, useContext, useRef, useState, type ReactNode, type KeyboardEvent } from "react";
import { HEADQUARTERS, STATIC_MAP_STOP_LIMIT } from "@/lib/delivery/policy";
import { DeliveryMap } from "./delivery-map";
import styles from "./delivery-desk.module.css";

type StopPreview = { id: string; overview: string; address: string | null; zone: string | null; loaded: boolean; salesperson: string | null; verified: boolean; onRoute: boolean; updatedAt: string };
export type QueueName = "selected" | "ready" | "attention";
type Queue = { name: QueueName; label: string; count: number; content: ReactNode };
const StopSelection = createContext<{ id: string | null; select: (id: string) => void } | null>(null);

export function useStopSelection() {
  return useContext(StopSelection);
}

export function StopFrame({ id, children }: { id: string; children: ReactNode }) {
  const selection = useContext(StopSelection);
  return <article className={`${styles.stop} ${selection?.id === id ? styles.activeStop : ""}`}>{children}</article>;
}

export function StopFocusButton({ id, overview }: { id: string; overview: string }) {
  const selection = useContext(StopSelection);
  return <button type="button" className={styles.button} aria-label={`View details for ${overview}`} aria-pressed={selection?.id === id} onClick={() => selection?.select(id)}>View details <span aria-hidden="true">↗</span></button>;
}

export function RouteWorkspace({ date, stops, queues, routeUrl, initialQueue = "selected" }: { date: string; stops: StopPreview[]; queues: Queue[]; routeUrl: string | null; initialQueue?: QueueName }) {
  const [activeQueue, setActiveQueue] = useState<QueueName>(initialQueue);
  const [activeStop, setActiveStop] = useState<string | null>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const currentQueue = queues.find((queue) => queue.name === activeQueue) ?? queues[0];
  const stop = stops.find((item) => item.id === activeStop);
  const officeMap = `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: HEADQUARTERS })}`;
  const stopMap = stop?.address ? `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: stop.address })}` : null;
  const mapStops = stop ? [stop] : stops.filter((item) => item.onRoute);
  const mapped = mapStops.filter((item) => item.verified);
  const mappedCount = Math.min(mapped.length, STATIC_MAP_STOP_LIMIT);
  const mapParams = new URLSearchParams({ date, v: mapped.slice(0, STATIC_MAP_STOP_LIMIT).map((item) => `${item.id}:${item.updatedAt}`).join("|") });
  if (stop) mapParams.set("stop", stop.id);
  const mapUrl = `/delivery-planning/map?${mapParams}`;
  const mapCaption = stop ? stop.verified ? "Selected destination · verified location" : "Headquarters · verify this stop to show its destination" :
    `Headquarters + ${mappedCount} verified ${mappedCount === 1 ? "stop" : "stops"}${mapped.length > STATIC_MAP_STOP_LIMIT ? ` of ${mapped.length}` : ""}${mapStops.some((item) => item.address && !item.verified) ? " · other addresses need verification" : ""}`;

  function selectQueue(name: QueueName) {
    setActiveQueue(name);
    setActiveStop(null);
  }

  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    if (event.key === "ArrowRight") next = (index + 1) % queues.length;
    else if (event.key === "ArrowLeft") next = (index + queues.length - 1) % queues.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = queues.length - 1;
    else return;
    event.preventDefault();
    selectQueue(queues[next].name);
    tabRefs.current[next]?.focus();
  }

  return (
    <StopSelection value={{ id: activeStop, select: setActiveStop }}>
      <section className={styles.workspace} aria-label="Route planning workspace">
        <div className={styles.queue}>
          <header className={styles.queueHeading}>
            <div><p className={styles.eyebrow}>Dispatch board · Local delivery</p><h2>{activeQueue === "ready" ? "Ready to schedule" : activeQueue === "attention" ? "Needs attention" : `${date} route`}</h2>{activeQueue !== "selected" ? <p className={styles.queueDate}>Viewing route: <time dateTime={date}>{date}</time></p> : null}</div>
            <span className={styles.savedBadge}>Saved stops</span>
          </header>
          <div role="tablist" aria-label="Delivery stop queues" className={styles.tabs}>
            {queues.map((queue, index) => <button key={queue.name} ref={(element) => { tabRefs.current[index] = element; }} id={`queue-tab-${queue.name}`} role="tab" type="button" aria-selected={activeQueue === queue.name} aria-controls={`queue-panel-${queue.name}`} tabIndex={activeQueue === queue.name ? 0 : -1} className={styles.tab} onClick={() => selectQueue(queue.name)} onKeyDown={(event) => handleTabKey(event, index)}>{queue.label}<span className={styles.tabCount}>{queue.count}</span></button>)}
          </div>
          {queues.map((queue) => (
            <div key={queue.name} id={`queue-panel-${queue.name}`} role="tabpanel" aria-labelledby={`queue-tab-${queue.name}`} tabIndex={0} hidden={queue.name !== activeQueue} className={`${styles.queueContent} ${queue.name === "ready" ? styles.readyQueue : ""}`}>
              {queue.count ? queue.content : <div className={styles.emptyQueue}>
                <h3>{queue.name === "selected" ? "No stops selected for this date" : queue.name === "ready" ? "Ready for your next stop" : "Everything is in good shape"}</h3>
                <p>{queue.name === "selected" ? "Open Ready and choose the stops you want on this route. Tasks without an address stay on the checklist." : queue.name === "ready" ? "Add an errand, pickup, or client visit above. It will appear here before you schedule it." : "Stops that need an address or customer preference resolved will appear here."}</p>
                {queue.name === "selected" && (queues.find((item) => item.name === "ready")?.count ?? 0) > 0 ? <button type="button" className={styles.button} onClick={() => selectQueue("ready")}>View Ready stops <span aria-hidden="true">→</span></button> : null}
              </div>}
            </div>
          ))}
          <span className="sr-only" role="status">{currentQueue.label}: {currentQueue.count} {currentQueue.count === 1 ? "stop" : "stops"}.</span>
        </div>
        <div className={styles.mapColumn}>
          <div className={styles.mapToolbar}>
            <div className={styles.legend} aria-label="Delivery zone legend"><span><i style={{ background: "#358a63" }} />Zone A</span><span><i style={{ background: "#3685a4" }} />Zone B</span><span><i style={{ background: "#d37b36" }} />Zone C</span></div>
            {stop ? <button type="button" className={styles.button} onClick={() => setActiveStop(null)}>Show route map</button> : null}
            <a className={styles.button} href={stopMap || routeUrl || officeMap} target="_blank" rel="noreferrer">Open Google Maps <span aria-hidden="true">↗</span></a>
          </div>
          <div className={styles.mapSurface}>
            <DeliveryMap key={mapUrl} url={mapUrl} description={`Google road map: ${mapCaption}. Pins show destinations, not a calculated driving path.`} />
            <span className={styles.mapCaption}>{mapCaption}</span>
          </div>
          <div className={styles.stopPreview} aria-live="polite">
            {stop ? <>
              <span className={styles.eyebrow}>{stop.verified ? `Zone ${stop.zone}` : "Selected stop"} · {stop.loaded ? "Loaded" : "Not loaded"}</span>
              <h3>{stop.overview}</h3><p>{stop.address || "Checklist only · no address"}{stop.salesperson ? ` · Salesperson: ${stop.salesperson}` : ""}</p>
              {stopMap ? <a href={stopMap} target="_blank" rel="noreferrer">Open this destination in Google Maps ↗</a> : null}
            </> : <p>Select a stop to review its destination and delivery details.</p>}
          </div>
        </div>
      </section>
    </StopSelection>
  );
}

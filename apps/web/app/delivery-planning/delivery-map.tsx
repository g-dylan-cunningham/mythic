"use client";

import { useEffect, useState } from "react";
import styles from "./delivery-desk.module.css";

export function DeliveryMap({ url, description }: { url: string; description: string }) {
  const [preview, setPreview] = useState({ image: "", error: "" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";
    async function load() {
      try {
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(typeof body?.message === "string" ? body.message : "The map could not be loaded. Try again.");
        }
        const image = await response.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(image);
        setPreview({ image: objectUrl, error: "" });
      } catch (error) {
        if (!controller.signal.aborted) setPreview({ image: "", error: error instanceof Error ? error.message : "The map could not be loaded. Try again." });
      }
    }
    void load();
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [url, attempt]);
  return <div className={styles.mapImageFrame}>
    {preview.image ?
      // Preserve Google's entire authenticated proxy image, including attribution.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={preview.image} alt={description} className={styles.mapImage} /> :
      <div className={styles.mapPlaceholder} role={preview.error ? "alert" : "status"}>
        <p className={styles.eyebrow}>Google road map</p>
        <h3>{preview.error ? "Map preview unavailable" : "Loading your map…"}</h3>
        {preview.error ? <><p>{preview.error}</p><button type="button" className={styles.button} onClick={() => { setPreview({ image: "", error: "" }); setAttempt((value) => value + 1); }}>Retry map</button></> : null}
      </div>}
  </div>;
}

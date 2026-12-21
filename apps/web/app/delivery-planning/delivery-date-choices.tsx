"use client";

import { useId } from 'react';
import { displayDay } from '@/lib/delivery/planning';
import { standardRunChoices, standardRunWindow } from '@/lib/delivery/standard-schedule';
import styles from './delivery-date-choices.module.css';

export function DeliveryDateChoices({ today, value, onChange, name, disabled=false }: {
  today:string; value:string; onChange:(date:string)=>void; name?:string; disabled?:boolean;
}) {
  const descriptionId=useId();
  const choices=standardRunChoices(today);
  const window=standardRunWindow();
  return <fieldset className={styles.choices} disabled={disabled} aria-describedby={descriptionId}>
    <legend>Delivery day · Tulsa time</legend>
    <p id={descriptionId}>Standard Mythic runs are {choices.map(choice=>`${choice.name}s`).join(' and ')} from {window}. Choose a standard day or a special date.</p>
    <div className={styles.cards}>{choices.map(choice=><button key={choice.name} type="button" aria-pressed={value===choice.date} onClick={()=>onChange(choice.date)}>
      <span className={styles.kicker}>Standard run · {window}</span>
      <strong>{choice.name}</strong>
      <span className={styles.date}>{choice.date===today?'Today · ':''}{displayDay(choice.date)}, {choice.date.slice(0,4)}</span>
    </button>)}</div>
    <label>Or choose a special delivery date<input type="date" name={name} min={today} value={value} onChange={event=>onChange(event.target.value)} required /></label>
  </fieldset>;
}

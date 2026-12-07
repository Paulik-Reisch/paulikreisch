'use client';
import { useState } from 'react';
import { groups, total } from './data';
import styles from './checkliste.module.css';

export function Checkliste() {
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const count = Object.values(checked).filter(Boolean).length;
  const toggle = (id: string) => setChecked((c) => ({ ...c, [id]: !c[id] }));
  return (
    <div className={styles.card}>
      <p className={styles.focus} aria-live="polite">{count} von {total} abgehakt</p>
      {groups.map((g, gi) => (
        <fieldset key={g.title} className={styles.group}>
          <legend>{g.title}</legend>
          {g.items.map((item, ii) => {
            const id = `k-${gi}-${ii}`;
            return (
              <label key={id} htmlFor={id} className={styles.row}>
                <input id={id} type="checkbox" checked={!!checked[id]} onChange={() => toggle(id)} />
                <span>{item}</span>
              </label>
            );
          })}
        </fieldset>
      ))}
      <div className={styles.actions}>
        <button type="button" onClick={() => setChecked({})}>Zurücksetzen</button>
        <button type="button" onClick={() => window.print()}>Drucken</button>
      </div>
    </div>
  );
}

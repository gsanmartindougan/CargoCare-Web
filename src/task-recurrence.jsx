import React, { useState } from 'react';
import {taskDateInput} from './task-dates.js';

const weekdays = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const dayMs = 86_400_000;

export function RecurrenceFields({timezone}) {
  const [frequency, setFrequency] = useState('');
  return <>
    <label>Repetición<select name="recurrence_frequency" value={frequency} onChange={event => setFrequency(event.target.value)}>
      <option value="">No se repite</option>
      <option value="daily">Diaria</option>
      <option value="weekly">Semanal</option>
    </select></label>
    {frequency && <>
      {frequency === 'weekly' && <fieldset className="assignment">
        <legend>Días de la semana</legend>
        {weekdays.map((day, index) => <label key={day}><input type="checkbox" name="recurrence_weekday" value={index + 1}/>{day}</label>)}
      </fieldset>}
      <label>Repetir hasta<input type="date" name="recurrence_until" required/></label>
      <small>La fecha final está incluida. La serie sigue el calendario y la hora local del espacio ({timezone || 'UTC'}).</small>
    </>}
  </>;
}

const isoWeekday = date => date.getUTCDay() || 7;

export function recurrencePayload(formData,startInstant,zone) {
  const frequency = formData.get('recurrence_frequency');
  if (!frequency) return {};
  if (frequency !== 'daily' && frequency !== 'weekly') throw new Error('Indica una frecuencia válida.');

  const start = new Date(`${taskDateInput(startInstant,zone).slice(0,10)}T00:00:00Z`);
  const until = String(formData.get('recurrence_until') || '');
  const end = new Date(`${until}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || Number.isNaN(end.getTime()) || end.toISOString().slice(0, 10) !== until) {
    throw new Error('Indica una fecha final válida.');
  }
  const limit = new Date(start);
  limit.setUTCFullYear(start.getUTCFullYear() + 1);
  if (end < start || end > limit) throw new Error('La fecha final debe estar dentro del año siguiente al inicio.');

  const days = frequency === 'weekly' ? [...new Set(formData.getAll('recurrence_weekday').map(Number))].sort((a, b) => a - b) : [];
  if (days.some(day => !Number.isInteger(day) || day < 1 || day > 7)) throw new Error('Selecciona días de la semana válidos.');
  if (frequency === 'weekly' && !days.includes(isoWeekday(start))) throw new Error('Selecciona el día inicial de la tarea.');
  if (frequency === 'daily' && (end - start) / dayMs + 1 > 366) throw new Error('La serie no puede superar 366 tareas.');

  return {
    client_request_id: crypto.randomUUID(),
    recurrence: {frequency, weekdays: days, until},
  };
}

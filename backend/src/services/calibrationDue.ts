import { config } from '../config.js';
import { daysUntil } from '../lib/dates.js';
import type { Instrument } from '@prisma/client';

export type DueStatus = 'UPCOMING' | 'DUE_SOON' | 'URGENT' | 'CRITICAL' | 'OVERDUE' | 'NOT_DUE' | 'NO_DATE';

const SEVERITY: Record<string, number> = {
  UPCOMING: 4,
  DUE_SOON: 3,
  URGENT: 2,
  CRITICAL: 1,
  OVERDUE: 0,
};

/** Deterministic due-status per instrument based on configurable thresholds */
export function computeDueStatus(instrument: {
  nextCalibrationDueDate: Date | null;
  lastCalibrationDate: Date | null;
  active: boolean;
}): { status: DueStatus; daysRemaining: number | null; severity: number } {
  if (!instrument.nextCalibrationDueDate) {
    if (!instrument.lastCalibrationDate) return { status: 'NO_DATE', daysRemaining: null, severity: 5 };
    return { status: 'NOT_DUE', daysRemaining: null, severity: 5 };
  }
  const days = daysUntil(instrument.nextCalibrationDueDate)!;
  let status: DueStatus;
  if (days < 0) status = 'OVERDUE';
  else if (days <= config.due.critical) status = 'CRITICAL';
  else if (days <= config.due.urgent) status = 'URGENT';
  else if (days <= config.due.soon) status = 'DUE_SOON';
  else status = 'UPCOMING';

  return { status, daysRemaining: days, severity: SEVERITY[status] };
}

/** Attach due status to a list of instruments */
export function attachDueStatus(instruments: Instrument[]) {
  return instruments.map((i) => ({ ...i, due: computeDueStatus(i) }));
}

export const DUE_COLORS: Record<string, string> = {
  UPCOMING: 'blue',
  DUE_SOON: 'yellow',
  URGENT: 'orange',
  CRITICAL: 'red',
  OVERDUE: 'red',
  NOT_DUE: 'gray',
  NO_DATE: 'gray',
};

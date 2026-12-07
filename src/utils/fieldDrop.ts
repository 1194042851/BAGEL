import {
  DEFAULT_TIMESERIES_SETTINGS,
  useTimeSeriesPanelStore,
} from '../store/panelUiStores';
import { defaultAlias, newSeriesId } from './alignSeries';

/** Payload carrier. `text/plain` so drops also work in a plain-text drop target and in tests. */
export const FIELD_DROP_MIME = 'text/plain';

export interface FieldDropPayload {
  bagId?: string;
  topic: string;
  field?: string;
}

export function isTimestampField(field: string): boolean {
  return field.startsWith('header.stamp');
}

export function encodeFieldDrag(
  dataTransfer: DataTransfer,
  payload: FieldDropPayload,
): void {
  dataTransfer.setData(FIELD_DROP_MIME, JSON.stringify(payload));
}

export function readFieldDrag(dataTransfer: DataTransfer): FieldDropPayload | null {
  const raw = dataTransfer.getData(FIELD_DROP_MIME);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as FieldDropPayload;
    if (!parsed || typeof parsed.topic !== 'string' || !parsed.topic) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** True when a drag in flight carries one of our field payloads. */
export function isFieldDrag(dataTransfer: DataTransfer): boolean {
  return dataTransfer.types.includes(FIELD_DROP_MIME);
}

/**
 * Append one field to a plot panel from outside the plot component (sidebar
 * drop target or the "+" picker). Alias de-duplication covers the fields this
 * module can see: other extras and expressions on the same panel.
 */
export function addFieldToPlot(
  panelId: string,
  payload: FieldDropPayload,
  field: string,
): void {
  const store = useTimeSeriesPanelStore.getState();
  const settings = store.byId[panelId] ?? DEFAULT_TIMESERIES_SETTINGS;
  const taken = new Set(settings.extraSeries.map((d) => d.alias));
  for (const e of settings.expressions) taken.add(e.id);
  store.update(panelId, {
    extraSeries: [
      ...settings.extraSeries,
      {
        id: newSeriesId(),
        bagId: payload.bagId ?? '',
        topic: payload.topic,
        field,
        alias: defaultAlias(payload.topic, field, taken),
      },
    ],
  });
}

import { Capacitor, registerPlugin } from '@capacitor/core';
import type { CalEvent } from '../shared/types';
import { widgetItems, type WidgetItem } from '../shared/widgetItems';

/** Native side: android/app/src/main/java/com/sayitscheduleit/app/WidgetBridgePlugin.java */
interface WidgetBridge {
  update(o: { items: WidgetItem[] }): Promise<void>;
  takeAction(): Promise<{ action?: 'add' | 'open' | 'home'; eventId?: string; start?: string }>;
}
const Bridge = registerPlugin<WidgetBridge>('WidgetBridge');

/** Save a fresh snapshot for the widget. Safe to call often; does nothing off Android. */
export async function updateWidget(events: CalEvent[]): Promise<void> {
  if (Capacitor.getPlatform() !== 'android') return;
  await Bridge.update({ items: widgetItems(events) });
}

/** The widget tap that opened the app, if any (each tap is returned once). */
export async function takeWidgetAction() {
  if (Capacitor.getPlatform() !== 'android') return {};
  try {
    return await Bridge.takeAction();
  } catch {
    return {};
  }
}

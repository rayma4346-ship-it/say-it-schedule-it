import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import type { DateSelectArg, EventContentArg, EventDropArg, EventInput } from '@fullcalendar/core';
import type { EventResizeDoneArg } from '@fullcalendar/interaction';
import { DateTime } from 'luxon';
import { ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { kindOf, type CalEvent, type Occurrence } from '../../../shared/types';
import { expandAll } from '../../../shared/recurrence';
import { addDays } from '../../../shared/dates';
import { useApp } from '../lib/app';
import { TZ } from '../lib/form';
import { fmtTime } from '../lib/format';
import { readLocal, readLocalList, writeLocal } from '../lib/local';
import { Menu, Segmented } from './ui';

export interface CalendarHandle {
  goTo: (date: string | Date) => void;
}

interface Props {
  onCreate: (range: { start: Date; end: Date; allDay: boolean; startStr: string; endStr: string }) => void;
}

type View = 'month' | 'week' | 'day';
const fcView = (v: View, phone: boolean) => (v === 'month' ? 'dayGridMonth' : v === 'day' ? 'timeGridDay' : phone ? 'timeGridThree' : 'timeGridWeek');

function toInput(o: Occurrence, tint: string, now: number): EventInput {
  const due = kindOf(o.event) === 'deadline';
  const day = due && !o.allDay ? DateTime.fromISO(o.start).setZone(TZ).toISODate()! : null;
  return {
    id: o.key,
    title: o.event.title,
    // A deadline is a moment, not a block: it sits at the top of its day with its time written on it.
    start: day ?? o.start,
    end: day ? addDays(day, 1) : o.end,
    allDay: !!day || o.allDay,
    // Repeating items are edited from the dialog (a drag would be ambiguous: one or all?).
    startEditable: !o.event.rrule,
    durationEditable: !o.event.rrule && !due,
    classNames: ['cal', ...tint.split(' '), due ? 'is-due' : '', o.done ? 'is-done' : '', !due && Date.parse(o.end) < now ? 'is-past' : ''].filter(Boolean),
    extendedProps: { occ: o, order: due ? 1 : 0 },
  };
}

function renderEvent(arg: EventContentArg) {
  const o = arg.event.extendedProps.occ as Occurrence | undefined;
  if (!o) return <div className="cal-body">{arg.timeText}</div>; // the shadow while dragging out a new event
  const due = kindOf(o.event) === 'deadline';
  const time = due ? (o.allDay ? '' : fmtTime(o.start)) : arg.event.allDay ? '' : arg.timeText;
  return (
    <div className="cal-body" title={[o.event.title, time, o.event.course, o.event.location].filter(Boolean).join('\n')}>
      {due && <span className="cal-ring" aria-label="due" />}
      {!due && time && <span className="cal-time">{time}</span>}
      <span className="cal-title">{arg.event.title}</span>
      {due && time && <span className="cal-time ml-1.5">{time}</span>}
    </div>
  );
}

export const CalendarView = forwardRef<CalendarHandle, Props>(function CalendarView({ onCreate }, ref) {
  const { events, tint, flash, open, phone } = useApp();
  const cal = useRef<FullCalendar>(null);
  const [range, setRange] = useState<{ start: Date; end: Date } | null>(null);
  const [title, setTitle] = useState('');
  const [view, setView] = useState<View>(() => readLocal('calView', ['month', 'week', 'day'], 'week'));
  const [deadlines, setDeadlines] = useState(() => readLocal('calDeadlines', ['1', '0'], '1') === '1');
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(readLocalList('calHidden')));
  useEffect(() => {
    writeLocal('calDeadlines', deadlines ? '1' : '0');
    writeLocal('calHidden', JSON.stringify([...hidden]));
  }, [deadlines, hidden]);

  const api = () => cal.current?.getApi();
  const change = (v: View, date?: Date) => {
    setView(v);
    writeLocal('calView', v);
    api()?.changeView(fcView(v, phone), date);
  };
  // Rotating a phone or narrowing the window swaps the week for three days.
  useEffect(() => {
    queueMicrotask(() => api()?.changeView(fcView(view, phone)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone]);
  useImperativeHandle(ref, () => ({ goTo: (date) => api()?.gotoDate(date) }));

  const courses = useMemo(() => [...new Set(events.map((e) => e.course).filter((c): c is string => !!c))].sort(), [events]);
  const inputs = useMemo(() => {
    if (!range) return [];
    const shown = events.filter((e) => (deadlines || kindOf(e) === 'event') && !(e.course && hidden.has(e.course)));
    return expandAll(shown, range.start, range.end, TZ).map((o) => toInput(o, tint(o.event.course), Date.now()));
  }, [events, deadlines, hidden, range, tint]);

  const persistMove = async (arg: EventDropArg | EventResizeDoneArg) => {
    const o = arg.event.extendedProps.occ as Occurrence;
    const ev = arg.event;
    let next: CalEvent;
    if (kindOf(o.event) === 'deadline') {
      if (ev.allDay) {
        // Dragged to another day: keep the time it's due.
        const day = ev.startStr.slice(0, 10);
        const at = DateTime.fromISO(o.start).setZone(TZ);
        const start = o.allDay ? day : DateTime.fromISO(day, { zone: TZ }).set({ hour: at.hour, minute: at.minute }).toUTC().toJSDate().toISOString();
        next = { ...o.event, start, end: o.allDay ? addDays(day, 1) : start };
      } else {
        const start = ev.start!.toISOString();
        next = { ...o.event, allDay: false, start, end: start };
      }
    } else if (ev.allDay) {
      const start = ev.startStr.slice(0, 10);
      const days = o.allDay ? Math.round((Date.parse(o.event.end) - Date.parse(o.event.start)) / 86_400_000) : 1;
      next = { ...o.event, allDay: true, start, end: ev.end ? ev.endStr.slice(0, 10) : addDays(start, Math.max(1, days)) };
    } else {
      const start = ev.start!.toISOString();
      next = { ...o.event, allDay: false, start, end: ev.end ? ev.end.toISOString() : new Date(ev.start!.getTime() + 3_600_000).toISOString() };
    }
    try {
      await window.api.updateEvent({ ...next, flags: [] });
      flash(`Moved “${o.event.title}”`, 'events');
    } catch {
      arg.revert();
    }
  };

  return (
    <div className="flex h-full flex-col px-2 pt-3 md:px-6 md:pt-6 md:pb-4">
      <div className="mb-2 flex flex-wrap items-center gap-1 px-1">
        <h1 className="mr-auto text-lg font-semibold tracking-tight md:text-2xl">{title}</h1>
        <button type="button" className="icon-btn" onClick={() => api()?.prev()} aria-label="Earlier">
          <ChevronLeft size={18} />
        </button>
        <button type="button" className="btn-quiet" onClick={() => api()?.today()}>
          Today
        </button>
        <button type="button" className="icon-btn" onClick={() => api()?.next()} aria-label="Later">
          <ChevronRight size={18} />
        </button>
        <Segmented value={view} options={[['month', 'Month'], ['week', phone ? '3 days' : 'Week'], ['day', 'Day']] as const} onChange={(v) => change(v)} label="Calendar view" small />
        <Menu icon={<SlidersHorizontal size={16} />} label="Show and hide">
          {() => (
            <>
              <label className="menu-item">
                <input type="checkbox" checked={deadlines} onChange={(e) => setDeadlines(e.target.checked)} /> Deadlines
              </label>
              {courses.length > 0 && <div className="mx-2.5 my-1 border-t border-line" />}
              {courses.map((c) => (
                <label key={c} className={`menu-item ${tint(c)}`}>
                  <input
                    type="checkbox"
                    checked={!hidden.has(c)}
                    onChange={() =>
                      setHidden((h) => {
                        const n = new Set(h);
                        if (!n.delete(c)) n.add(c);
                        return n;
                      })
                    }
                  />
                  <span className="dot" /> {c}
                </label>
              ))}
            </>
          )}
        </Menu>
      </div>
      <div className="min-h-0 flex-1">
        <FullCalendar
          ref={cal}
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
          initialView={fcView(view, phone)}
          headerToolbar={false}
          views={{ timeGridThree: { type: 'timeGrid', duration: { days: 3 } }, timeGrid: { displayEventEnd: false } }}
          allDayText=""
          longPressDelay={350}
          height="100%"
          firstDay={1}
          nowIndicator
          editable
          selectable
          selectMirror
          dayMaxEvents={phone ? 3 : 4}
          eventMaxStack={4}
          scrollTime="07:30:00"
          slotDuration="00:30:00"
          slotLabelInterval="01:00"
          slotLabelFormat={{ hour: 'numeric', meridiem: 'short' }}
          dayHeaderContent={(a) => DateTime.fromJSDate(a.date, { zone: 'utc' }).toFormat(a.view.type === 'dayGridMonth' ? 'ccc' : 'ccc d')}
          eventTimeFormat={{ hour: 'numeric', minute: '2-digit', meridiem: 'short' }}
          eventOrder="order,start,title"
          eventDisplay="block"
          events={inputs}
          datesSet={(info) => {
            setTitle(info.view.type === 'timeGridDay' ? DateTime.fromJSDate(info.start).toFormat('ccc, LLL d') : info.view.type === 'dayGridMonth' ? info.view.title : DateTime.fromJSDate(info.start).toFormat('LLLL yyyy'));
            setRange((r) => (r && r.start.getTime() === info.start.getTime() && r.end.getTime() === info.end.getTime() ? r : { start: info.start, end: info.end }));
          }}
          eventContent={renderEvent}
          eventClick={(info) => {
            info.jsEvent.preventDefault();
            open(info.event.extendedProps.occ as Occurrence);
          }}
          eventDrop={persistMove}
          eventResize={persistMove}
          dateClick={phone ? (info) => info.view.type === 'dayGridMonth' && change('day', info.date) : undefined}
          select={(info: DateSelectArg) => {
            // On a phone a tap in the month opens that day; a new event needs a longer press on the hours.
            if (!(phone && info.view.type === 'dayGridMonth')) onCreate({ start: info.start, end: info.end, allDay: info.allDay, startStr: info.startStr, endStr: info.endStr });
            info.view.calendar.unselect();
          }}
        />
      </div>
    </div>
  );
});

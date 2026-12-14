package com.sayitscheduleit.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.text.format.DateFormat;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Home screen widget: the next few events and deadlines, plus a "+" that opens the app with the text box ready.
 *
 * The web app writes a snapshot of upcoming items through {@link WidgetBridgePlugin}. This class only reads it,
 * so the widget works while the app is closed. Labels ("Today", "Tomorrow") are worked out here at draw time,
 * and Android redraws every 30 minutes so finished items drop off.
 */
public class UpcomingWidget extends AppWidgetProvider {

    static final String PREFS = "upcoming_widget";
    static final String KEY_ITEMS = "items";
    static final String EXTRA_ACTION = "sisi_widget_action";
    static final String EXTRA_EVENT_ID = "sisi_event_id";
    static final String EXTRA_START = "sisi_start";

    private static final int[] ROW_IDS = { R.id.row0, R.id.row1, R.id.row2, R.id.row3, R.id.row4, R.id.row5 };
    private static final int[] PRIO_IDS = { R.id.prio0, R.id.prio1, R.id.prio2, R.id.prio3, R.id.prio4, R.id.prio5 };
    private static final int[] TITLE_IDS = { R.id.title0, R.id.title1, R.id.title2, R.id.title3, R.id.title4, R.id.title5 };
    private static final int[] WHEN_IDS = { R.id.when0, R.id.when1, R.id.when2, R.id.when3, R.id.when4, R.id.when5 };

    private static final class Item {
        String id, start, title, priority, kind;
        long startMs, endMs;
        boolean allDay;
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) draw(context, manager, id);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        draw(context, manager, id);
    }

    /** Redraw every placed widget (called after the app saves a new snapshot). */
    static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, UpcomingWidget.class));
        for (int id : ids) draw(context, manager, id);
    }

    private static void draw(Context context, AppWidgetManager manager, int widgetId) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_upcoming);
        long now = System.currentTimeMillis();
        List<Item> items = load(context, now);

        // How many rows fit: 44dp each, below the header (40dp) and padding (12dp top and bottom, 4dp gap).
        Bundle opts = manager.getAppWidgetOptions(widgetId);
        int heightDp = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 180) : 180;
        int fit = Math.max(1, Math.min(ROW_IDS.length, (heightDp - 68) / 44));

        int overdue = 0;
        for (Item it : items) if (isOverdue(it, now)) overdue++;
        v.setTextViewText(R.id.widget_count, items.isEmpty() ? "" : overdue > 0 ? overdue + " overdue" : String.valueOf(items.size()));

        for (int i = 0; i < ROW_IDS.length; i++) {
            if (i >= fit || i >= items.size()) {
                v.setViewVisibility(ROW_IDS[i], View.GONE);
                continue;
            }
            Item it = items.get(i);
            v.setViewVisibility(ROW_IDS[i], View.VISIBLE);
            v.setTextViewText(PRIO_IDS[i], glyph(it.priority));
            v.setTextColor(PRIO_IDS[i], context.getColor(colorFor(it.priority)));
            v.setContentDescription(PRIO_IDS[i], it.priority + " priority");
            v.setTextViewText(TITLE_IDS[i], ("deadline".equals(it.kind) ? "⏰ " : "") + it.title);
            v.setTextViewText(WHEN_IDS[i], when(context, it, now));
            v.setTextColor(WHEN_IDS[i], context.getColor(isOverdue(it, now) ? R.color.widget_overdue : R.color.widget_ink_soft));
            v.setOnClickPendingIntent(ROW_IDS[i], openIntent(context, "open", it.id, it.start, 100 + i));
        }

        v.setViewVisibility(R.id.widget_empty, items.isEmpty() ? View.VISIBLE : View.GONE);
        v.setOnClickPendingIntent(R.id.widget_add, openIntent(context, "add", null, null, 1));
        v.setOnClickPendingIntent(R.id.widget_header, openIntent(context, "home", null, null, 2));
        v.setOnClickPendingIntent(R.id.widget_empty, openIntent(context, "add", null, null, 3));
        manager.updateAppWidget(widgetId, v);
    }

    private static List<Item> load(Context context, long now) {
        List<Item> out = new ArrayList<>();
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String json = prefs.getString(KEY_ITEMS, null);
        if (json == null) return out;
        try {
            JSONArray arr = new JSONArray(json);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.getJSONObject(i);
                Item it = new Item();
                it.id = o.getString("id");
                it.start = o.getString("start");
                it.title = o.optString("title", "Untitled");
                it.priority = o.optString("priority", "Medium");
                it.kind = o.optString("kind", "event");
                it.startMs = o.getLong("startMs");
                it.endMs = o.getLong("endMs");
                it.allDay = o.optBoolean("allDay", false);
                // Events drop off once they end; open deadlines stay (shown as overdue).
                if ("event".equals(it.kind) && it.endMs <= now) continue;
                out.add(it);
            }
        } catch (Exception ignored) {
            // A bad snapshot shows the empty state; the app writes a fresh one next time it opens.
        }
        return out;
    }

    private static boolean isOverdue(Item it, long now) {
        return "deadline".equals(it.kind) && it.startMs < now;
    }

    /** "Today · 3:00 PM", "Tomorrow · All day", "Thu, Dec 17 · 9:00 AM", "Due today 11:59 PM", "Overdue · Mon". */
    private static String when(Context context, Item it, long now) {
        boolean deadline = "deadline".equals(it.kind);
        String day = dayLabel(it.startMs, now);
        String time = it.allDay ? (deadline ? "" : "All day") : DateFormat.getTimeFormat(context).format(new Date(it.startMs));
        if (deadline && it.startMs < now) return "Overdue · " + day;
        if (deadline) return ("Due " + (day.equals("Today") || day.equals("Tomorrow") ? day.toLowerCase(Locale.getDefault()) : day) + (time.isEmpty() ? "" : " " + time)).trim();
        if (!it.allDay && it.startMs <= now) return "Now · until " + DateFormat.getTimeFormat(context).format(new Date(it.endMs));
        return day + " · " + time;
    }

    private static String dayLabel(long ms, long now) {
        Calendar a = Calendar.getInstance(), b = Calendar.getInstance();
        a.setTimeInMillis(now);
        b.setTimeInMillis(ms);
        a.set(Calendar.HOUR_OF_DAY, 0); a.set(Calendar.MINUTE, 0); a.set(Calendar.SECOND, 0); a.set(Calendar.MILLISECOND, 0);
        b.set(Calendar.HOUR_OF_DAY, 0); b.set(Calendar.MINUTE, 0); b.set(Calendar.SECOND, 0); b.set(Calendar.MILLISECOND, 0);
        long days = Math.round((b.getTimeInMillis() - a.getTimeInMillis()) / 86_400_000.0);
        if (days == 0) return "Today";
        if (days == 1) return "Tomorrow";
        String pattern = days > 1 && days < 7 ? "EEE" : DateFormat.getBestDateTimePattern(Locale.getDefault(), "EEEMMMd");
        return new java.text.SimpleDateFormat(pattern, Locale.getDefault()).format(new Date(ms));
    }

    private static String glyph(String p) {
        return "High".equals(p) ? "▲" : "Low".equals(p) ? "▽" : "◆";
    }

    private static int colorFor(String p) {
        return "High".equals(p) ? R.color.widget_high : "Low".equals(p) ? R.color.widget_low : R.color.widget_medium;
    }

    private static PendingIntent openIntent(Context context, String action, String eventId, String start, int requestCode) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        // A unique data URI keeps each row's PendingIntent separate.
        intent.setData(Uri.parse("sisi-widget://" + action + "/" + requestCode));
        intent.putExtra(EXTRA_ACTION, action);
        if (eventId != null) intent.putExtra(EXTRA_EVENT_ID, eventId);
        if (start != null) intent.putExtra(EXTRA_START, start);
        return PendingIntent.getActivity(context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}

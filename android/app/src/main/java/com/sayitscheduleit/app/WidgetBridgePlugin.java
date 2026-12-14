package com.sayitscheduleit.app;

import android.content.Intent;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Bridge between the web app and the Home screen widget.
 *  - update({ items }): save the upcoming-items snapshot and redraw the widget.
 *  - takeAction(): the widget tap that opened the app ("add" or "open" an event), once, or {} if none.
 */
@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {

    private static JSObject pending;

    /** Called by MainActivity for the launch intent and for new intents while the app is open. */
    static synchronized void remember(Intent intent) {
        if (intent == null) return;
        String action = intent.getStringExtra(UpcomingWidget.EXTRA_ACTION);
        if (action == null) return;
        JSObject o = new JSObject();
        o.put("action", action);
        String id = intent.getStringExtra(UpcomingWidget.EXTRA_EVENT_ID);
        String start = intent.getStringExtra(UpcomingWidget.EXTRA_START);
        if (id != null) o.put("eventId", id);
        if (start != null) o.put("start", start);
        pending = o;
        // Don't replay the same tap if Android hands us this intent again (e.g. after rotation).
        intent.removeExtra(UpcomingWidget.EXTRA_ACTION);
    }

    @PluginMethod
    public void update(PluginCall call) {
        JSArray items = call.getArray("items");
        if (items == null) {
            call.reject("items is required");
            return;
        }
        getContext().getSharedPreferences(UpcomingWidget.PREFS, android.content.Context.MODE_PRIVATE)
            .edit().putString(UpcomingWidget.KEY_ITEMS, items.toString()).apply();
        UpcomingWidget.refreshAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void takeAction(PluginCall call) {
        JSObject out;
        synchronized (WidgetBridgePlugin.class) {
            out = pending != null ? pending : new JSObject();
            pending = null;
        }
        call.resolve(out);
    }
}

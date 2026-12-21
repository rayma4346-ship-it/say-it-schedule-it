package com.sayitscheduleit.app;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

/** Receives text, screenshots and PDFs from Android's Share menu and hands them to the app. */
@CapacitorPlugin(name = "ShareTarget")
public class ShareTargetPlugin extends Plugin {

    private static final int MAX_FILES = 5;
    private static final int MAX_BYTES = 20 * 1024 * 1024;

    private JSObject waiting;

    @Override
    public void load() {
        accept(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        accept(intent);
    }

    /** Gives the app what was shared, once. */
    @PluginMethod
    public void take(PluginCall call) {
        JSObject result = new JSObject();
        synchronized (this) {
            if (waiting != null) result.put("shared", waiting);
            waiting = null;
        }
        call.resolve(result);
    }

    private void accept(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        boolean one = Intent.ACTION_SEND.equals(action);
        if (!one && !Intent.ACTION_SEND_MULTIPLE.equals(action)) return;
        // Reopening from the recent-apps list repeats the old intent; it isn't a new share.
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;

        final List<Uri> uris = new ArrayList<>();
        if (one) {
            Uri uri = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
            if (uri != null) uris.add(uri);
        } else {
            ArrayList<Uri> many = IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri.class);
            if (many != null) uris.addAll(many);
        }
        CharSequence body = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        String text = body == null ? "" : body.toString();
        if (subject != null && !subject.isEmpty() && !text.contains(subject)) text = text.isEmpty() ? subject : subject + "\n" + text;
        final String shownText = text;
        getActivity().setIntent(new Intent(Intent.ACTION_MAIN)); // so a screen restart doesn't share it again

        new Thread(() -> {
            JSObject shared = new JSObject();
            JSArray files = new JSArray();
            String error = uris.size() > MAX_FILES ? "Only the first " + MAX_FILES + " files were added." : null;
            for (int i = 0; i < Math.min(uris.size(), MAX_FILES); i++) {
                try {
                    files.put(read(uris.get(i)));
                } catch (Exception e) {
                    error = e instanceof TooLarge ? "That file is over 20 MB." : "Couldn't open that file. Try sharing a screenshot of it.";
                }
            }
            shared.put("text", shownText);
            shared.put("files", files);
            if (error != null) shared.put("error", error);
            synchronized (this) {
                waiting = shared;
            }
            notifyListeners("shared", new JSObject());
        }).start();
    }

    private static class TooLarge extends IOException {}

    private JSObject read(Uri uri) throws IOException {
        // Only files another app chose to share; never a path into this app's own storage.
        String authority = uri.getAuthority();
        if (!ContentResolver.SCHEME_CONTENT.equals(uri.getScheme()) || authority == null || authority.startsWith(getContext().getPackageName())) {
            throw new IOException("not a shared file");
        }
        ContentResolver resolver = getContext().getContentResolver();
        String type = resolver.getType(uri);
        String name = "shared file";
        try (Cursor c = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0);
        } catch (Exception e) {
            // The name is only a label.
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (InputStream in = resolver.openInputStream(uri)) {
            if (in == null) throw new IOException("empty");
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
                if (out.size() > MAX_BYTES) throw new TooLarge();
            }
        }
        JSObject file = new JSObject();
        file.put("name", name);
        file.put("type", type == null ? "" : type);
        file.put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
        return file;
    }
}

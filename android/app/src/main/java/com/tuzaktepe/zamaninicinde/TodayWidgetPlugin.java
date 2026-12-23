package com.tuzaktepe.zamaninicinde;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.SystemClock;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "TodayWidget")
public class TodayWidgetPlugin extends Plugin {
    static final String OPEN_TODAY_ACTION = "com.tuzaktepe.zamaninicinde.OPEN_TODAY";
    static final String OPEN_CURRENT_SKY_ACTION = "com.tuzaktepe.zamaninicinde.OPEN_CURRENT_SKY";
    static final String PREFERENCES = "today_widget";
    static final String SNAPSHOT_KEY = "snapshot";
    private static final String GENERATION_KEY = "generation";
    static final WidgetPublication PUBLICATION = new WidgetPublication();

    static final class PreferencesStore implements WidgetPublication.Store {
        private final SharedPreferences prefs;

        PreferencesStore(Context context) {
            prefs = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE);
        }

        @Override public long generation() { return prefs.getLong(GENERATION_KEY, 0); }

        @Override public boolean save(long next, String raw) {
            long previous = generation();
            String original = prefs.getString(SNAPSHOT_KEY, null);
            // commit can report a disk failure after updating SharedPreferences'
            // in-memory map. Restore the pair before allowing a provider to read it.
            boolean saved = false;
            try {
                saved = prefs.edit().putLong(GENERATION_KEY, next).putString(SNAPSHOT_KEY, raw).commit();
                return saved;
            } finally {
                if (!saved) {
                    if (!prefs.edit().putLong(GENERATION_KEY, previous).putString(SNAPSHOT_KEY, original).commit())
                        throw new IllegalStateException("Widget rollback not confirmed");
                }
            }
        }
    }
    private String pendingOpenAction = null;

    @Override
    public void load() {
        consumeIntent(getActivity().getIntent());
    }

    private void consumeIntent(Intent intent) {
        if (intent == null) return;
        if (OPEN_TODAY_ACTION.equals(intent.getAction())) pendingOpenAction = OPEN_TODAY_ACTION;
        else if (OPEN_CURRENT_SKY_ACTION.equals(intent.getAction())) pendingOpenAction = OPEN_CURRENT_SKY_ACTION;
        else return;
        intent.setAction(null);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        consumeIntent(intent);
        if (OPEN_CURRENT_SKY_ACTION.equals(pendingOpenAction) && hasListeners("openCurrentSky")) {
            notifyListeners("openCurrentSky", new JSObject());
            pendingOpenAction = null;
        } else if (OPEN_TODAY_ACTION.equals(pendingOpenAction) && hasListeners("openToday")) {
            notifyListeners("openToday", new JSObject());
            pendingOpenAction = null;
        }
    }

    @PluginMethod
    public void consumeOpenAction(PluginCall call) {
        JSObject result = new JSObject();
        result.put("openToday", OPEN_TODAY_ACTION.equals(pendingOpenAction));
        result.put("openCurrentSky", OPEN_CURRENT_SKY_ACTION.equals(pendingOpenAction));
        pendingOpenAction = null;
        call.resolve(result);
    }

    @PluginMethod
    public void reserve(PluginCall call) {
        String signature = call.getString("signature");
        Integer interval = call.getInt("minimumInterval");
        if (signature == null || !signature.matches("[0-9a-f]{64}") || interval == null || interval < 0) {
            call.reject("Widget isteği geçersiz.");
            return;
        }
        try {
            String ticket = PUBLICATION.reserve(new PreferencesStore(getContext()), signature,
                SystemClock.elapsedRealtime(), interval);
            JSObject result = new JSObject();
            if (ticket != null) result.put("ticket", ticket);
            else result.put("skipped", true);
            call.resolve(result);
        } catch (RuntimeException error) {
            call.reject("Widget sırası alınamadı.");
        }
    }

    @PluginMethod
    public void update(PluginCall call) {
        JSObject snapshot = call.getObject("snapshot");
        if (snapshot == null) {
            call.reject("Widget snapshot bulunamadı.");
            return;
        }
        Context context = getContext().getApplicationContext();
        try {
            boolean saved = PUBLICATION.publish(new PreferencesStore(context), call.getString("ticket"),
                snapshot.toString(), () -> TodayWidgetRefresh.refresh(context));
            JSObject result = new JSObject();
            result.put("saved", saved);
            call.resolve(result);
        } catch (RuntimeException error) {
            call.reject("Widget güncellenemedi.");
        }
    }
}

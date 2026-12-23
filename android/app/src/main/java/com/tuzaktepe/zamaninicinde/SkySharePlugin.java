package com.tuzaktepe.zamaninicinde;

import android.content.Intent;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

@CapacitorPlugin(name = "SkyShare")
public class SkySharePlugin extends Plugin {
    private static final long MAX_FILE_AGE_MS = 24L * 60L * 60L * 1000L;

    @PluginMethod
    public void share(PluginCall call) {
        String dataUrl = call.getString("dataUrl");
        String requestedName = call.getString("filename", "zamanin-icinde.png");
        if (dataUrl == null || !dataUrl.startsWith("data:image/png;base64,")) {
            call.reject("Geçerli PNG verisi bulunamadı.");
            return;
        }
        try {
            File directory = new File(getContext().getCacheDir(), "shared-sky");
            if (!directory.exists() && !directory.mkdirs()) throw new IllegalStateException("Geçici paylaşım dizini oluşturulamadı.");
            cleanup(directory);
            String safeName = requestedName.replaceAll("[^a-zA-Z0-9._-]", "-");
            File image = new File(directory, System.currentTimeMillis() + "-" + safeName);
            byte[] png = Base64.decode(dataUrl.substring(dataUrl.indexOf(',') + 1), Base64.DEFAULT);
            try (FileOutputStream output = new FileOutputStream(image)) { output.write(png); }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", image);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("image/png");
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            String title = call.getString("title", "Gökyüzünü paylaş");
            getActivity().runOnUiThread(() -> {
                getActivity().startActivity(Intent.createChooser(send, title));
                call.resolve();
            });
        } catch (Exception error) {
            call.reject("Paylaşım görseli hazırlanamadı.", error);
        }
    }

    @PluginMethod
    public void save(PluginCall call) {
        String dataUrl = call.getString("dataUrl");
        String requestedName = call.getString("filename", "zamanin-icinde.png");
        if (dataUrl == null || !dataUrl.startsWith("data:image/png;base64,")) {
            call.reject("Geçerli PNG verisi bulunamadı.");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            call.reject("Galeriye izinsiz kaydetme Android 10 ve sonrasında desteklenir.");
            return;
        }
        String safeName = requestedName.replaceAll("[^a-zA-Z0-9._-]", "-");
        ContentValues values = new ContentValues();
        values.put(MediaStore.Images.Media.DISPLAY_NAME, safeName);
        values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
        values.put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/ZamaninIcinde");
        values.put(MediaStore.Images.Media.IS_PENDING, 1);
        Uri uri = null;
        try {
            uri = getContext().getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            if (uri == null) throw new IllegalStateException("Galeri kaydı oluşturulamadı.");
            byte[] png = Base64.decode(dataUrl.substring(dataUrl.indexOf(',') + 1), Base64.DEFAULT);
            try (OutputStream output = getContext().getContentResolver().openOutputStream(uri)) {
                if (output == null) throw new IllegalStateException("Galeri dosyası açılamadı.");
                output.write(png);
            }
            values.clear();
            values.put(MediaStore.Images.Media.IS_PENDING, 0);
            getContext().getContentResolver().update(uri, values, null, null);
            call.resolve();
        } catch (Exception error) {
            if (uri != null) getContext().getContentResolver().delete(uri, null, null);
            call.reject("Görsel galeriye kaydedilemedi.", error);
        }
    }

    private void cleanup(File directory) {
        File[] files = directory.listFiles();
        if (files == null) return;
        long cutoff = System.currentTimeMillis() - MAX_FILE_AGE_MS;
        for (File file : files) if (file.isFile() && file.lastModified() < cutoff) file.delete();
    }
}

package app.planboard.offline;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.*;

/** Only Android's document picker can select a destination. The page never supplies a file path. */
public final class PlanFiles {
    private final Activity activity;
    private final WebView web;
    private final int requestCode;
    private File tmp;
    private OutputStream output;
    private String title;
    private String type;

    PlanFiles(Activity activity, WebView web, int requestCode) {
        this.activity = activity;
        this.web = web;
        this.requestCode = requestCode;
    }

    @JavascriptInterface public synchronized boolean start(String name, String mime) {
        if (tmp != null || name == null) return false;
        title = new File(name).getName();
        type = mime != null && mime.matches("[a-zA-Z0-9.+-]+/[a-zA-Z0-9.+-]+") ? mime : "application/octet-stream";
        try {
            tmp = File.createTempFile("plan-export-", ".tmp", activity.getCacheDir());
            output = new BufferedOutputStream(new FileOutputStream(tmp));
            return true;
        } catch (IOException e) { abort(); return false; }
    }

    @JavascriptInterface public synchronized boolean append(String base64) {
        if (output == null || base64 == null || base64.length() > 262144) return false;
        try {
            output.write(Base64.decode(base64, Base64.NO_WRAP));
            return true;
        } catch (IOException | IllegalArgumentException e) { return false; }
    }

    @JavascriptInterface public synchronized void abort() {
        if (output != null) try { output.close(); } catch (IOException ignored) { }
        if (tmp != null) tmp.delete();
        output = null;
        tmp = null;
    }

    @JavascriptInterface public synchronized void chooseDestination() {
        if (output == null) return;
        try { output.close(); } catch (IOException e) { abort(); notifyPage("error"); return; }
        output = null;
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(type).putExtra(Intent.EXTRA_TITLE, title);
        activity.runOnUiThread(() -> {
            try { activity.startActivityForResult(create, requestCode); }
            catch (android.content.ActivityNotFoundException e) { abort(); notifyPage("error"); }
        });
    }

    synchronized void finish(Uri dest) {
        if (tmp == null) return;
        if (dest == null || !"content".equals(dest.getScheme())) { abort(); notifyPage("cancel"); return; }
        File source = tmp;
        tmp = null;
        new Thread(() -> {
            try (InputStream in = new FileInputStream(source);
                 OutputStream out = activity.getContentResolver().openOutputStream(dest, "w")) {
                if (out == null) throw new IOException("Missing destination");
                byte[] buffer = new byte[65536];
                int len;
                while ((len = in.read(buffer)) != -1) out.write(buffer, 0, len);
            } catch (IOException | SecurityException e) {
                notifyPage("error");
                return;
            } finally { source.delete(); }
            notifyPage("saved");
        }, "Plan export").start();
    }

    private void notifyPage(String status) {
        activity.runOnUiThread(() -> {
            if (!activity.isDestroyed()) web.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('plan-file-result',{detail:'" + status + "'}))", null);
        });
    }
}

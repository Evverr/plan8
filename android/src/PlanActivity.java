package app.planboard.offline;

import android.Manifest;
import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Canvas;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;

public final class PlanActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final int IMPORT = 1, EXPORT = 2, MIC = 3;
    private WebView web;
    private PenOverlay penOverlay;
    private ValueCallback<Uri[]> picker;
    private PermissionRequest microphone;
    private PlanFiles files;

    // Huawei Pencil Engine delivers one broadcast for the pair of taps on the barrel.
    private static final String PENCIL_TAP = "com.huawei.stylus.action.BUTTON_DOUBLE_PRESSED";
    private boolean listeningForPencil;
    private final BroadcastReceiver pencil = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (!PENCIL_TAP.equals(intent.getAction()) || !listeningForPencil || !hasWindowFocus()) return;
            // Honour Huawei's current-tool/eraser mode. Do not override palette or disabled mode.
            try {
                if (Settings.Global.getInt(getContentResolver(), "double_click_switch_mode", 0) != 0) return;
            } catch (SecurityException unavailable) { return; }
            web.evaluateJavascript("window.dispatchEvent(new Event('planx:pencil-eraser'))", null);
        }
    };

    private void listenForPencil(boolean enable) {
        if (enable == listeningForPencil || !"HUAWEI".equalsIgnoreCase(Build.MANUFACTURER)) return;
        if (enable) {
            IntentFilter filter = new IntentFilter(PENCIL_TAP);
            // The sender is Huawei's stylus service, outside the application.
            if (Build.VERSION.SDK_INT >= 33) registerReceiver(pencil, filter, Context.RECEIVER_EXPORTED);
            else registerReceiver(pencil, filter);
        } else {
            unregisterReceiver(pencil);
        }
        listeningForPencil = enable;
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        listenForPencil(focused && web != null && !isFinishing() && !isDestroyed());
    }

    private static boolean local(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getAuthority());
    }

    private static String mime(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "application/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".webp")) return "image/webp";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".ttf")) return "font/ttf";
        if (path.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    private WebResourceResponse resource(Uri uri) {
        // Let WebView decode embedded pictures, fonts and formula previews itself.
        if ("data".equals(uri.getScheme()) || "blob".equals(uri.getScheme())) return null;
        String path = uri.getPath();
        if (local(uri) && path != null && !path.contains("..") && !path.contains("\\")) {
            if ("/".equals(path)) path = "/index.html";
            try {
                InputStream bytes = getAssets().open("web" + path);
                String type = mime(path);
                String encoding = type.startsWith("text/") || path.endsWith(".js") || path.endsWith(".svg") ? "UTF-8" : null;
                String csp = "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' blob:; "
                    + "style-src 'self' 'unsafe-inline'; object-src 'none'; frame-src 'none'; "
                    + "connect-src 'self' data: blob:; base-uri 'none'; form-action 'none'";
                return new WebResourceResponse(type, encoding, 200, "OK",
                    Collections.singletonMap("Content-Security-Policy", csp), bytes);
            } catch (IOException ignored) { }
        }
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", Collections.emptyMap(),
            new ByteArrayInputStream(new byte[0]));
    }

    private void setStatusTheme(boolean dark) {
        getWindow().setStatusBarColor(dark ? Color.rgb(36, 38, 44) : Color.WHITE);
        View decor = getWindow().getDecorView();
        int flags = decor.getSystemUiVisibility();
        decor.setSystemUiVisibility(dark ? flags & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                                         : flags | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        // Match the last Plan theme while WebView loads its saved settings.
        setStatusTheme(getPreferences(MODE_PRIVATE).getBoolean("dark", false));
        web = new WebView(this) {
            @Override protected void onDraw(Canvas canvas) {
                super.onDraw(canvas);
                if (penOverlay != null) penOverlay.afterBoardDraw();
            }
        };
        WebSettings prefs = web.getSettings();
        prefs.setJavaScriptEnabled(true);
        prefs.setDomStorageEnabled(true);
        prefs.setAllowFileAccess(false);
        prefs.setAllowContentAccess(false);
        prefs.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        prefs.setTextZoom(100);
        prefs.setSupportZoom(false);
        files = new PlanFiles(this, web, EXPORT);
        web.addJavascriptInterface(files, "PlanFiles");
        web.addJavascriptInterface(new Object() {
            @JavascriptInterface public void setDark(boolean dark) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    setStatusTheme(dark);
                    getPreferences(MODE_PRIVATE).edit().putBoolean("dark", dark).apply();
                });
            }
        }, "PlanTheme");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return resource(request.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (local(uri)) return false;
                if (request.isForMainFrame() && request.hasGesture() &&
                    ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                    catch (android.content.ActivityNotFoundException ignored) { }
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
                if (picker != null) picker.onReceiveValue(null);
                picker = result;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(intent, IMPORT); }
                catch (android.content.ActivityNotFoundException unavailable) { picker = null; result.onReceiveValue(null); }
                return true;
            }

            @Override public void onPermissionRequest(PermissionRequest request) {
                String[] resources = request.getResources();
                if (!local(request.getOrigin()) || resources.length != 1 ||
                    !PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resources[0]) || microphone != null) {
                    request.deny();
                } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(resources);
                } else {
                    microphone = request;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MIC);
                }
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (request == microphone) microphone = null;
            }
        });
        FrameLayout board = new FrameLayout(this);
        board.addView(web);
        penOverlay = new PenOverlay(web);
        board.addView(penOverlay);
        setContentView(board);
        web.loadUrl("https://" + HOST + "/");
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == MIC && microphone != null) {
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED)
                microphone.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else microphone.deny();
            microphone = null;
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == EXPORT) files.finish(uri);
        if (request != IMPORT || picker == null) return;
        ArrayList<Uri> uris = new ArrayList<>();
        if (uri != null && "content".equals(uri.getScheme())) uris.add(uri);
        if (result == RESULT_OK && data != null && data.getClipData() != null) {
            for (int i = 0; i < data.getClipData().getItemCount(); i++) {
                Uri entry = data.getClipData().getItemAt(i).getUri();
                if (entry != null && "content".equals(entry.getScheme()) && !uris.contains(entry)) uris.add(entry);
            }
        }
        ValueCallback<Uri[]> done = picker;
        picker = null;
        done.onReceiveValue(uris.isEmpty() ? null : uris.toArray(new Uri[0]));
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("(()=>{const x=document.querySelector('.formula-help .panel-heading-close,.formula-pop:not([hidden]) .panel-heading-close');if(x)x.click();return !!x})()", result -> {
            if ("true".equals(result)) return;
            if (web.canGoBack()) web.goBack();
            else moveTaskToBack(true);
        });
    }

    @Override protected void onDestroy() {
        listenForPencil(false);
        if (picker != null) picker.onReceiveValue(null);
        files.abort();
        web.destroy();
        super.onDestroy();
    }
}

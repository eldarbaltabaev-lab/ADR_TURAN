package kz.adr.rooms;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.JsResult;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.ByteArrayInputStream;
import java.io.IOException;

/** Одно окно с maid.html из самого приложения (assets/): по сети идут только данные, сайт не загружается. */
public class Main extends Activity {
    // адрес, который Google закрепил за файлами внутри приложений: в интернет запросы к нему не уходят
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // вход и неотправленные отметки хранятся на телефоне
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                String p = u.getPath() == null ? "" : u.getPath().replaceFirst("^/", "");
                String type = p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "text/javascript" : "application/octet-stream";
                try {
                    return new WebResourceResponse(type, "utf-8", getAssets().open(p));
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !HOST.equals(r.getUrl().getHost());      // другие адреса в приложении не открываются
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsConfirm(WebView v, String url, String text, JsResult res) {
                new AlertDialog.Builder(Main.this).setMessage(text)
                    .setPositiveButton("Да", (d, w) -> res.confirm())
                    .setNegativeButton("Нет", (d, w) -> res.cancel())
                    .setOnCancelListener(d -> res.cancel()).show();
                return true;
            }
        });
        FrameLayout box = new FrameLayout(this);
        box.setBackgroundColor(0xff014a84);
        box.addView(web);
        // Android 15 рисует окно под строкой состояния: отступаем от неё, от полосы жестов и от клавиатуры
        if (Build.VERSION.SDK_INT >= 30) box.setOnApplyWindowInsetsListener((v, in) -> {
            Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        });
        setContentView(box);
        web.loadUrl("https://" + HOST + "/maid.html");
    }

    @Override
    protected void onPause() { super.onPause(); web.onPause(); }

    @Override
    protected void onResume() { super.onResume(); web.onResume(); }

    @Override
    protected void onDestroy() { web.destroy(); super.onDestroy(); }
}

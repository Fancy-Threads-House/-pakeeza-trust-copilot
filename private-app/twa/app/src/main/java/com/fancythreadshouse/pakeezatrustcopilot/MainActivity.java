package com.fancythreadshouse.pakeezatrustcopilot;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;

import androidx.browser.customtabs.CustomTabsIntent;
import androidx.browser.trusted.TrustedWebActivityIntent;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;

/**
 * Minimal Trusted Web Activity launcher for the hosted Pakeeza Trust Copilot PWA.
 *
 * The heavy lifting (UI, service worker, evidence pack) lives at
 * https://the-lord-sea.web.app/prototype/. This activity launches a genuine
 * Trusted Web Activity (no URL bar once Digital Asset Links verification
 * succeeds). If no TWA-capable browser is installed, it falls back to a Custom
 * Tab and finally to a plain browser Intent.
 */
public class MainActivity extends Activity {

    private static final String HOST = "the-lord-sea.web.app";
    private static final String START_URL = "https://" + HOST + "/prototype/";
    private static final int BRAND_BACKGROUND = 0xFF0B1220;
    private static final int BRAND_ACCENT = 0xFF34D399;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (savedInstanceState == null) {
            launch(resolveLaunchUrl(getIntent()));
        }
    }

    private String resolveLaunchUrl(Intent intent) {
        if (intent == null || intent.getData() == null) return START_URL;
        Uri data = intent.getData();
        if ("https".equals(data.getScheme())
                && HOST.equals(data.getHost())
                && data.getPath() != null
                && data.getPath().startsWith("/prototype/")) {
            return data.toString();
        }
        return START_URL;
    }

    private void launch(String url) {
        Uri uri = Uri.parse(url);
        TrustedWebActivityIntentBuilder builder =
                new TrustedWebActivityIntentBuilder(uri)
                        .setToolbarColor(BRAND_BACKGROUND)
                        .setNavigationBarColor(BRAND_BACKGROUND)
                        .setNavigationBarDividerColor(BRAND_ACCENT);

        try {
            TrustedWebActivityIntent twa = builder.build(null);
            twa.launchTrustedWebActivity(this);
            finish();
            return;
        } catch (RuntimeException ignored) {
            // Fall through: browser without TWA support, or verification flow
            // unavailable on this device.
        }

        try {
            CustomTabsIntent customTab = builder.buildCustomTabsIntent();
            customTab.intent.setData(uri);
            startActivity(customTab.intent);
            finish();
            return;
        } catch (RuntimeException ignored) {
            // Fall through to a plain browser view.
        }

        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
            finish();
        } catch (ActivityNotFoundException noBrowser) {
            Toast.makeText(
                    this,
                    "No browser available to open Pakeeza Trust Copilot",
                    Toast.LENGTH_LONG).show();
        }
    }
}

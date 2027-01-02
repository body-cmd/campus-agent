package com.bodycmd.campusagent

import android.net.ConnectivityManager
import android.net.Network
import android.os.Bundle
import android.view.View
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
    private val network by lazy { getSystemService(ConnectivityManager::class.java) }
    private var listener: ConnectivityManager.NetworkCallback? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        val content = findViewById<View>(android.R.id.content)
        ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
            val areas = WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            val padding = insets.getInsets(areas)
            view.setPadding(padding.left, padding.top, padding.right, padding.bottom)
            insets
        }
        ViewCompat.requestApplyInsets(content)
    }

    // WebView can report navigator.onLine=true on an offline cold start.
    override fun onWebViewCreate(webView: WebView) {
        super.onWebViewCreate(webView)
        listener?.let { network.unregisterNetworkCallback(it) }
        val callback = object : ConnectivityManager.NetworkCallback() {
            fun refresh() = webView.post { webView.setNetworkAvailable(network.activeNetwork != null) }
            override fun onAvailable(network: Network) { refresh() }
            override fun onLost(network: Network) { refresh() }
        }
        listener = callback
        network.registerDefaultNetworkCallback(callback)
        webView.setNetworkAvailable(network.activeNetwork != null)
    }

    override fun onDestroy() {
        listener?.let { network.unregisterNetworkCallback(it) }
        listener = null
        super.onDestroy()
    }
}

package com.alcohol_tracker

import com.facebook.react.modules.network.CustomClientBuilder
import com.facebook.react.modules.network.NetworkingModule
import java.io.IOException
import java.net.SocketTimeoutException
import java.util.concurrent.TimeUnit
import okhttp3.Interceptor

/**
 * Lets the app give up a connection to the server that died with the network it was opened on.
 *
 * All requests to a host share one HTTP/2 connection. Android closes it when the network's address
 * goes away, but a network can also die and keep its address (the Android 7 emulator does that with
 * mobile data off). OkHttp then goes on using the dead connection. Only a read timeout makes it
 * check: it pings the server, and a connection that doesn't answer within a second gets no new
 * requests. React Native sets no timeouts, and a request aborted from JavaScript doesn't count as
 * one. So the app's health probe hung on the dead connection every time, and the app stayed offline
 * until it was restarted.
 *
 * A ping interval for all connections would also find a dead one, but it would cut off photo
 * uploads on a slow network, where the ping waits behind the data.
 */
object ApiReadTimeouts {
    // Guarded by __tests__/unit/ApiReadTimeouts.test.ts, together with the JavaScript side.
    private const val API_PATH_PREFIX = "/v1/"
    private const val PROBE_PATH = "/v1/healthz"

    // `probeApiReachability` in UserConnectionContext.tsx aborts the probe itself. This has to be
    // shorter, or OkHttp never gets to its check.
    private const val PROBE_TIMEOUT_MS = 5_000

    // A request that was under way when the network went away stays on the dead connection, and the
    // queued writes wait behind it. The server ends every request after 60 seconds, so no answer is
    // lost. The queue sends a failed write again, with the same idempotency key.
    private const val API_TIMEOUT_MS = 65_000

    private val interceptor = Interceptor { chain ->
        val request = chain.request()
        val path = request.url.encodedPath
        if (!path.startsWith(API_PATH_PREFIX)) {
            return@Interceptor chain.proceed(request)
        }
        val timeout = if (path == PROBE_PATH) PROBE_TIMEOUT_MS else API_TIMEOUT_MS
        try {
            chain.withReadTimeout(timeout, TimeUnit.MILLISECONDS).proceed(request)
        } catch (e: SocketTimeoutException) {
            // JavaScript then gets "Network request failed", which it treats as a broken connection.
            // It doesn't know the error that React Native makes of a timeout.
            throw IOException("No answer from the server", e)
        }
    }

    /** Applies to the HTTP requests made from JavaScript. Call it before React Native starts. */
    fun install() {
        NetworkingModule.setCustomClientBuilder(
            CustomClientBuilder { builder -> builder.addInterceptor(interceptor) }
        )
    }
}

package com.alcohol_tracker

import com.facebook.react.modules.network.CustomClientBuilder
import com.facebook.react.modules.network.NetworkingModule
import java.util.concurrent.TimeUnit
import okhttp3.Interceptor

/**
 * Lets the app drop a connection to kiroku-api that died with the network it was opened on.
 *
 * All requests to a host share one HTTP/2 connection. When a network goes away and the system
 * doesn't close its connections (seen on Android 7.0), OkHttp goes on using the dead one. Only a
 * read timeout makes it check: it pings the server, and a connection that doesn't answer within a
 * second gets no new requests. React Native sets no timeouts, and a request aborted from
 * JavaScript doesn't count as one, so the app's health probe hung on the dead connection every
 * time and the app stayed offline until it was restarted.
 *
 * So the probe (`probeApiReachability` in UserConnectionContext.tsx) gets a read timeout, which has
 * to be shorter than the one after which JavaScript aborts it. Other requests keep no timeout here,
 * because some may take long. A ping interval for all connections would also find a dead one, but it
 * would cut off uploads on a slow network, where the ping waits behind the data.
 */
object HealthProbeTimeout {
    // Guarded by __tests__/unit/HealthProbeTimeout.test.ts, together with the JavaScript side.
    private const val HEALTH_PATH = "/v1/healthz"
    private const val READ_TIMEOUT_MS = 5000

    private val interceptor = Interceptor { chain ->
        val request = chain.request()
        if (request.url.encodedPath == HEALTH_PATH) {
            chain.withReadTimeout(READ_TIMEOUT_MS, TimeUnit.MILLISECONDS).proceed(request)
        } else {
            chain.proceed(request)
        }
    }

    /** Applies to every request made from JavaScript. Call it before React Native starts. */
    fun install() {
        NetworkingModule.setCustomClientBuilder(
            CustomClientBuilder { builder -> builder.addInterceptor(interceptor) }
        )
    }
}

package app.pelton.mobile

import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

/**
 * How Pelton looks for mail while it is not on screen: a periodic check
 * through WorkManager, and on request the mail service that keeps the
 * connection open. While Battery Saver is on (and the phone is not charging)
 * the service is stopped and the checks are spaced out; both come back when
 * it ends.
 */
object Background {
    private const val TAG = "Pelton"
    private const val WORK = "mail-check"

    // The shortest period WorkManager allows, and the one used to save energy.
    private const val CHECK_MINUTES = 15L
    private const val SAVING_CHECK_MINUTES = 60L

    private var wanted: Pair<Boolean, Boolean>? = null

    /** Applies what Go asked for: on schedules the check, instant runs the service. */
    @Synchronized
    fun apply(context: Context, on: Boolean, instant: Boolean) {
        wanted = on to instant
        update(context)
    }

    /** Applies the last request again, after the energy saving state changed. */
    @Synchronized
    fun refresh(context: Context) {
        if (wanted != null) {
            update(context)
        }
    }

    private fun update(context: Context) {
        val (on, instant) = wanted ?: return
        val saving = EnergySaver.active(context)
        val work = WorkManager.getInstance(context)
        if (on) {
            val minutes = if (saving) SAVING_CHECK_MINUTES else CHECK_MINUTES
            val request = PeriodicWorkRequestBuilder<MailCheckWorker>(minutes, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build()
            work.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.UPDATE, request)
        } else {
            work.cancelUniqueWork(WORK)
        }
        val service = Intent(context, MailService::class.java)
        if (on && instant && !saving) {
            try {
                ContextCompat.startForegroundService(context, service)
            } catch (e: Exception) {
                // Android refuses to start it while the app is in the background;
                // the next start of the app tries again.
                Log.w(TAG, "start the mail service", e)
            }
        } else {
            context.stopService(service)
        }
    }
}

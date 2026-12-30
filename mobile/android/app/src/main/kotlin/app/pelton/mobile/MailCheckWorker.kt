package app.pelton.mobile

import android.content.Context
import androidx.work.Worker
import androidx.work.WorkerParameters

/** One periodic background check, scheduled by [Background]. */
class MailCheckWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        PeltonNative.ensureRunning(applicationContext)
        PeltonNative.nativeBackgroundSync(BUDGET_SECONDS)
        // A failed check waits for the next period rather than retrying sooner.
        return Result.success()
    }

    override fun onStopped() {
        PeltonNative.nativeBackgroundSyncCancel()
    }

    private companion object {
        // WorkManager allows ten minutes; a check of the inboxes needs far less.
        const val BUDGET_SECONDS = 60
    }
}

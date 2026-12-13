package app.pelton.mobile

import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/**
 * Instant notifications: keeps the process, and with it Go's IMAP IDLE
 * connections, alive while Pelton is not on screen. Android requires the
 * ongoing notification; it is on its own channel at the lowest importance.
 * Runs only while [Background] wants it.
 */
class MailService : Service() {
    private val idle = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            val power = context.getSystemService(PowerManager::class.java)
            // Doze held the network back; connections may have died meanwhile.
            if (!power.isDeviceIdleMode) {
                PeltonNative.nativeWake()
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        ServiceCompat.startForeground(
            this,
            MailNotifications.CONNECTION_ID,
            ongoing(),
            ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
        )
        PeltonNative.ensureRunning(this)
        ContextCompat.registerReceiver(
            this,
            idle,
            IntentFilter(PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED),
            ContextCompat.RECEIVER_NOT_EXPORTED,
        )
    }

    // Restarted by the system after it had to end the process; Go starts again
    // in onCreate.
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_STICKY

    override fun onDestroy() {
        unregisterReceiver(idle)
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun ongoing() = NotificationCompat.Builder(this, MailNotifications.CONNECTION_CHANNEL)
        .setSmallIcon(R.drawable.ic_stat_pelton)
        .setContentTitle(getString(R.string.connection_notification))
        .setOngoing(true)
        .setSilent(true)
        .setPriority(NotificationCompat.PRIORITY_MIN)
        .setCategory(NotificationCompat.CATEGORY_SERVICE)
        .setContentIntent(
            PendingIntent.getActivity(
                this,
                0,
                Intent(this, PeltonActivity::class.java),
                PendingIntent.FLAG_IMMUTABLE,
            ),
        )
        .build()
}

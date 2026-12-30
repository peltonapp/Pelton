package app.pelton.mobile

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.PowerManager
import androidx.core.content.ContextCompat

/**
 * Follows Battery Saver: energy saving is on while it is and the phone is not
 * charging. A change respaces the background checks, stops or restarts the
 * mail service and tells Go.
 */
object EnergySaver {
    @Volatile
    private var last: Boolean? = null

    fun active(context: Context): Boolean {
        val power = context.getSystemService(PowerManager::class.java)
        val battery = context.getSystemService(BatteryManager::class.java)
        return power.isPowerSaveMode && !battery.isCharging
    }

    fun watch(context: Context) {
        val app = context.applicationContext
        last = active(app)
        val filter = IntentFilter().apply {
            addAction(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED)
            addAction(Intent.ACTION_POWER_CONNECTED)
            addAction(Intent.ACTION_POWER_DISCONNECTED)
        }
        ContextCompat.registerReceiver(
            app,
            object : BroadcastReceiver() {
                override fun onReceive(context: Context, intent: Intent) {
                    val now = active(app)
                    if (now == last) {
                        return
                    }
                    last = now
                    Background.refresh(app)
                    PeltonNative.nativeEnergySavingChanged(now)
                }
            },
            filter,
            ContextCompat.RECEIVER_NOT_EXPORTED,
        )
    }
}

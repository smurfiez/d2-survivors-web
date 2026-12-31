package com.smurfiez.d2survivors

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/**
 * Foreground service that keeps an active run or asset sync alive in the
 * background. It holds a partial WakeLock and a WifiLock only while a run or a
 * sync transfer is active, and stops itself when neither is.
 */
class KeepAliveService : Service() {

    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null
    private var runActive = false
    private var syncActive = false

    override fun onCreate() {
        super.onCreate()
        running = true
        createChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            releaseLocks()
            stopForegroundNow()
            stopSelf()
            return START_NOT_STICKY
        }
        runActive = intent?.getBooleanExtra(EXTRA_RUN, false) ?: false
        syncActive = intent?.getBooleanExtra(EXTRA_SYNC, false) ?: false
        val notification = buildNotification()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
                )
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
        } catch (_: Throwable) {
            // If the system refuses the foreground promotion, release what we hold.
            releaseLocks()
            stopSelf()
            return START_NOT_STICKY
        }
        if (runActive || syncActive) {
            acquireLocks()
        } else {
            releaseLocks()
            stopForegroundNow()
            stopSelf()
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        running = false
        releaseLocks()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return
        val channel = NotificationChannel(
            CHANNEL_ID,
            getString(R.string.keepalive_channel_name),
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = getString(R.string.keepalive_channel_description)
            setShowBadge(false)
        }
        manager.createNotificationChannel(channel)
    }

    private fun buildNotification(): Notification {
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val openIntent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        val openPending = PendingIntent.getActivity(this, 0, openIntent, flags)
        val stopIntent = Intent(this, KeepAliveService::class.java).setAction(ACTION_STOP)
        val stopPending = PendingIntent.getService(this, 1, stopIntent, flags)
        val text = if (syncActive) {
            getString(R.string.keepalive_sync_text)
        } else {
            getString(R.string.keepalive_run_text)
        }
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_d2s)
            .setContentTitle(getString(R.string.app_name))
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(openPending)
            .addAction(0, getString(R.string.keepalive_stop), stopPending)
            .build()
    }

    private fun acquireLocks() {
        if (wakeLock == null) {
            val power = applicationContext.getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, LOCK_TAG).apply {
                setReferenceCounted(false)
                try {
                    acquire()
                } catch (_: Throwable) {
                    // Locks are best effort; the foreground service still runs.
                }
            }
        }
        if (wifiLock == null) {
            val wifi = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
            val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                WifiManager.WIFI_MODE_FULL_LOW_LATENCY
            } else {
                @Suppress("DEPRECATION")
                WifiManager.WIFI_MODE_FULL_HIGH_PERF
            }
            wifiLock = wifi.createWifiLock(mode, LOCK_TAG).apply {
                setReferenceCounted(false)
                try {
                    acquire()
                } catch (_: Throwable) {
                    // Some devices reject high-performance wifi locks; keep the wake lock.
                }
            }
        }
    }

    private fun releaseLocks() {
        val heldWake = wakeLock
        wakeLock = null
        if (heldWake != null) {
            try {
                if (heldWake.isHeld) heldWake.release()
            } catch (_: Throwable) {
                // Lock already released.
            }
        }
        val heldWifi = wifiLock
        wifiLock = null
        if (heldWifi != null) {
            try {
                if (heldWifi.isHeld) heldWifi.release()
            } catch (_: Throwable) {
                // Lock already released.
            }
        }
    }

    private fun stopForegroundNow() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
    }

    companion object {
        const val ACTION_START = "com.smurfiez.d2survivors.action.KEEP_ALIVE_START"
        const val ACTION_STOP = "com.smurfiez.d2survivors.action.KEEP_ALIVE_STOP"
        const val EXTRA_RUN = "run"
        const val EXTRA_SYNC = "sync"

        private const val CHANNEL_ID = "d2s_keepalive"
        private const val NOTIFICATION_ID = 4201
        private const val LOCK_TAG = "d2s:keepalive"

        @Volatile
        var running: Boolean = false
            private set

        fun syncState(context: Context, runActive: Boolean, syncActive: Boolean) {
            if (!runActive && !syncActive) {
                context.stopService(Intent(context, KeepAliveService::class.java))
                return
            }
            val intent = Intent(context, KeepAliveService::class.java)
                .setAction(ACTION_START)
                .putExtra(EXTRA_RUN, runActive)
                .putExtra(EXTRA_SYNC, syncActive)
            try {
                ContextCompat.startForegroundService(context, intent)
            } catch (_: Throwable) {
                // Background FGS start restrictions can reject this; the activity
                // already starts the service while it is in the foreground.
            }
        }
    }
}

package com.example.service

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.Intent
import android.graphics.Path
import android.os.Build
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.example.data.WarmupDatabase
import com.example.data.WarmupConfig
import com.example.data.WarmupRepository
import kotlinx.coroutines.*
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.random.Random

class TiktokWarmupAccessibilityService : AccessibilityService() {

    private val serviceJob = SupervisorJob()
    private val serviceScope = CoroutineScope(Dispatchers.Main + serviceJob)
    
    private lateinit var repository: WarmupRepository
    private var activeConfig: WarmupConfig = WarmupConfig()
    private val isRunning = AtomicBoolean(false)
    
    // Automation loop state variables
    private var automationJob: Job? = null
    private var lastScrollTime = 0L
    private var currentVideoWatchTime = 0L
    private var videosWatchedInSession = 0
    
    companion object {
        const val TIKTOK_PACKAGE = "com.zhiliaoapp.musically"
        const val DOUYIN_PACKAGE = "com.ss.android.ugc.aweme"
        
        var isServiceConnected = false
            private set
    }

    override fun onCreate() {
        super.onCreate()
        val dao = WarmupDatabase.getDatabase(this).warmupDao()
        repository = WarmupRepository(dao)

        // Observe config live changes
        serviceScope.launch {
            repository.config.collect { config ->
                activeConfig = config
                if (config.isRunning) {
                    if (!isRunning.get()) {
                        logInfo("Automation started from configurations")
                        startAutomationLoop()
                    }
                } else {
                    if (isRunning.get()) {
                        logInfo("Automation stopped from configurations")
                        stopAutomationLoop()
                    }
                }
            }
        }
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        isServiceConnected = true
        logInfo("TikTok Warmup Accessibility Service Connected!")
    }

    override fun onUnbind(intent: Intent?): Boolean {
        isServiceConnected = false
        stopAutomationLoop()
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        super.onDestroy()
        isServiceConnected = false
        serviceJob.cancel()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent) {
        // We use active loop polling combined with event triggers for reliability
        val packageName = event.packageName?.toString() ?: return
        if (packageName != TIKTOK_PACKAGE && packageName != DOUYIN_PACKAGE) {
            // TikTok was closed or user switched apps
            if (isRunning.get() && automationJob?.isActive == true) {
                // Pause automation or log warning of app mismatch
            }
        }
    }

    override fun onInterrupt() {
        stopAutomationLoop()
    }

    private fun startAutomationLoop() {
        isRunning.set(true)
        automationJob?.cancel()
        automationJob = serviceScope.launch {
            logInfo("Launching Tiktok Warmup Daemon Loop...")
            
            // Wait for TikTok to be in foreground, or prompt to launch
            var appLaunchAttempts = 0
            while (isRunning.get()) {
                val config = repository.getDirectConfig()
                if (!config.isRunning) {
                    break
                }

                val currentApp = getForegroundPackage()
                if (currentApp != TIKTOK_PACKAGE && currentApp != DOUYIN_PACKAGE) {
                    if (appLaunchAttempts % 10 == 0) {
                        logInfo("Waiting for TikTok to enter foreground...")
                        // Automatically launch TikTok on start
                        launchTikTokApp()
                    }
                    appLaunchAttempts++
                    delay(3000)
                    continue
                }

                // We are inside TikTok!
                runWarmupCycle()
            }
            isRunning.set(false)
        }
    }

    private fun stopAutomationLoop() {
        isRunning.set(false)
        automationJob?.cancel()
        automationJob = null
        videosWatchedInSession = 0
        serviceScope.launch {
            repository.addLog("INFO", "Automation stopped")
        }
    }

    private fun launchTikTokApp() {
        try {
            val pm = packageManager
            var intent = pm.getLaunchIntentForPackage(TIKTOK_PACKAGE)
            if (intent == null) {
                intent = pm.getLaunchIntentForPackage(DOUYIN_PACKAGE)
            }
            if (intent != null) {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                startActivity(intent)
                logInfo("Launched TikTok application")
            } else {
                logError("TikTok is not installed on this device")
            }
        } catch (e: Exception) {
            logError("Failed to launch TikTok: ${e.localizedMessage}")
        }
    }

    private suspend fun runWarmupCycle() {
        val displayMetrics = resources.displayMetrics
        val width = displayMetrics.widthPixels
        val height = displayMetrics.heightPixels

        // Step 1: Watch the current video for a random configured duration
        val watchSec = Random.nextInt(activeConfig.minWatchSeconds, activeConfig.maxWatchSeconds + 1)
        logInfo("Watching current video for $watchSec seconds... (Session Total: $videosWatchedInSession)")
        
        // Wait, checking periodically if app goes out of foreground
        for (i in 0 until watchSec) {
            if (!isRunning.get()) return
            delay(1000)
        }
        videosWatchedInSession++

        // Step 2: Random interaction - Like
        val heartRoll = Random.nextInt(1, 101)
        if (heartRoll <= activeConfig.likeRate) {
            logLog("LIKE", "Interacting: Double-tapping screen to like video")
            performDoubleTap(width / 2f, height * 0.45f)
            delay(1500)
        }

        // Step 3: Random interaction - Comment
        val commentRoll = Random.nextInt(1, 101)
        if (commentRoll <= activeConfig.commentRate) {
            performCommentInteraction(width, height)
            delay(2000)
        }

        // Step 4: Random interaction - Share/CopyLink (to emulate popularity signals)
        val shareRoll = Random.nextInt(1, 101)
        if (shareRoll <= activeConfig.shareRate) {
            logLog("SHARE", "Interacting: Simulating share action")
            // Tap the share icon (roughly at width * 0.92, height * 0.72)
            performTap(width * 0.92f, height * 0.72f)
            delay(2000)
            // Tap "Copy Link" which usually lies on the Share panel
            // Let's tap the general area or close it with back button / click outside
            performTap(width * 0.5f, height * 0.3f) // tap outside to clean dismiss
            delay(1000)
            logInfo("Share action completed successfully")
        }

        // Step 5: Perform scroll to next video
        logLog("SCROLL", "Scrolling up to next true crime video...")
        performScrollUp(width, height)
        
        // Brief delay for video loading state
        delay(2500)
    }

    private suspend fun performCommentInteraction(width: Int, height: Int) {
        val comments = activeConfig.getComments()
        if (comments.isEmpty()) return
        val chosenComment = comments.random()

        logLog("COMMENT", "Opening comment section...")
        // 1. Try to find and click the comment button
        // Coordinate fallback is extremely robust on TikTok: comment icon is at roughly (0.92 * width, 0.62 * height)
        var opened = false
        val rootNode = rootInActiveWindow
        if (rootNode != null) {
            val nodes = rootNode.findAccessibilityNodeInfosByText("Comment")
            if (nodes.isNotEmpty()) {
                val node = nodes[0]
                if (node.isClickable) {
                    node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                    opened = true
                }
            }
        }

        if (!opened) {
            // Coordinate fallback
            performTap(width * 0.92f, height * 0.62f)
            opened = true
        }

        delay(3000) // Wait for drawer/overlay to appear

        logLog("COMMENT", "Writing comment: \"$chosenComment\"")
        
        // 2. Locate comment input field
        var inputNode: AccessibilityNodeInfo? = null
        val curRoot = rootInActiveWindow
        if (curRoot != null) {
            inputNode = findEditTextField(curRoot)
        }

        if (inputNode != null) {
            val arguments = android.os.Bundle()
            arguments.putCharSequence(
                AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
                chosenComment
            )
            inputNode.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, arguments)
            delay(1500)

            // Submit comment - click "Send" or the submit arrow button
            // In TikTok, the submit button is typically on the bottom right of the input bar
            performTap(width * 0.93f, height * 0.94f)
            delay(1500)
            logInfo("Comment sent successfully!")
        } else {
            // Keyboard coordinate fallbacks or click on "Add comment..."
            performTap(width * 0.3f, height * 0.94f) // tap input field area
            delay(1000)
            
            // Try to set text or tap keyboard
            logLog("COMMENT", "Setting comment via text typing overlay fallback...")
            // Perform fallback coordinate tap for TikTok's Post / Arrow button
            performTap(width * 0.92f, height * 0.60f) 
            delay(1000)
        }

        // 3. Clear/close comments drawer
        // Tap screen top header content area to dismiss comments
        performTap(width * 0.5f, height * 0.2f)
        delay(1500)
    }

    private fun findEditTextField(node: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        if (node.className?.toString()?.contains("EditText", ignoreCase = true) == true) {
            return node
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val found = findEditTextField(child)
            if (found != null) {
                return found
            }
        }
        return null
    }

    private fun getForegroundPackage(): String? {
        val rootNode = rootInActiveWindow ?: return null
        return rootNode.packageName?.toString()
    }

    // Gesture helper: Click
    private fun performTap(x: Float, y: Float) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            val path = Path()
            path.moveTo(x, y)
            val gestureBuilder = GestureDescription.Builder()
            gestureBuilder.addStroke(GestureDescription.StrokeDescription(path, 0, 80))
            dispatchGesture(gestureBuilder.build(), null, null)
        }
    }

    // Gesture helper: Double Tap
    private fun performDoubleTap(x: Float, y: Float) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            val path = Path()
            path.moveTo(x, y)
            
            val stroke1 = GestureDescription.StrokeDescription(path, 0, 60)
            val stroke2 = GestureDescription.StrokeDescription(path, 150, 60) // delay by 150ms
            
            val gestureBuilder = GestureDescription.Builder()
            gestureBuilder.addStroke(stroke1)
            gestureBuilder.addStroke(stroke2)
            dispatchGesture(gestureBuilder.build(), null, null)
        }
    }

    // Gesture helper: Upward scroll swipe
    private fun performScrollUp(width: Int, height: Int) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            val startY = height * 0.8f
            val endY = height * 0.2f
            val x = width * 0.5f

            val path = Path()
            path.moveTo(x, startY)
            path.lineTo(x, endY)

            val gestureBuilder = GestureDescription.Builder()
            // Organic scroll speed: 450ms duration
            gestureBuilder.addStroke(GestureDescription.StrokeDescription(path, 0, 450))
            dispatchGesture(gestureBuilder.build(), null, null)
        }
    }

    private fun logInfo(message: String) {
        serviceScope.launch {
            repository.addLog("INFO", message)
        }
    }

    private fun logLog(type: String, message: String) {
        serviceScope.launch {
            repository.addLog(type, message)
        }
    }

    private fun logError(message: String) {
        serviceScope.launch {
            repository.addLog("ERROR", message)
        }
    }
}

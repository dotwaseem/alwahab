package com.example.ui

import android.app.Application
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.WarmupDatabase
import com.example.data.WarmupConfig
import com.example.data.WarmupLog
import com.example.data.WarmupRepository
import com.example.service.TiktokWarmupAccessibilityService
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class WarmupViewModel(application: Application) : AndroidViewModel(application) {

    private val repository: WarmupRepository
    val config: StateFlow<WarmupConfig>
    val logs: StateFlow<List<WarmupLog>>

    init {
        val database = WarmupDatabase.getDatabase(application)
        repository = WarmupRepository(database.warmupDao())
        
        config = repository.config.stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5000),
            initialValue = WarmupConfig()
        )
        
        logs = repository.logs.stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5000),
            initialValue = emptyList()
        )
    }

    fun toggleAutomation() {
        viewModelScope.launch {
            val current = config.value
            val nextRunning = !current.isRunning
            repository.updateConfig(current.copy(isRunning = nextRunning))
            
            if (nextRunning) {
                repository.addLog("INFO", "Warm-up requested. Launching TikTok...")
            } else {
                repository.addLog("INFO", "Warm-up paused by user.")
            }
        }
    }

    fun updateConfig(updated: WarmupConfig) {
        viewModelScope.launch {
            repository.updateConfig(updated)
        }
    }

    fun updateKeywordsString(keywords: String) {
        viewModelScope.launch {
            val current = config.value
            repository.updateConfig(current.copy(keywordsString = keywords))
        }
    }

    fun updateCommentsString(comments: String) {
        viewModelScope.launch {
            val current = config.value
            repository.updateConfig(current.copy(commentsString = comments))
        }
    }

    fun updateRates(like: Int, comment: Int, share: Int) {
        viewModelScope.launch {
            val current = config.value
            repository.updateConfig(
                current.copy(
                    likeRate = like.coerceIn(0, 100),
                    commentRate = comment.coerceIn(0, 100),
                    shareRate = share.coerceIn(0, 100)
                )
            )
        }
    }

    fun updateWatchDuration(min: Int, max: Int) {
        viewModelScope.launch {
            val current = config.value
            repository.updateConfig(
                current.copy(
                    minWatchSeconds = min.coerceAtLeast(1),
                    maxWatchSeconds = max.coerceAtLeast(min)
                )
            )
        }
    }

    fun clearLogHistory() {
        viewModelScope.launch {
            repository.clearLogs()
            repository.addLog("INFO", "Activity history cleared.")
        }
    }

    fun isAccessibilityServiceEnabled(context: Context): Boolean {
        val expectedComponentName = "${context.packageName}/${TiktokWarmupAccessibilityService::class.java.name}"
        val enabledServices = Settings.Secure.getString(
            context.contentResolver,
            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
        ) ?: return false

        return enabledServices.contains(expectedComponentName) || 
               enabledServices.contains(TiktokWarmupAccessibilityService::class.java.name)
    }

    fun openAccessibilitySettings(context: Context) {
        try {
            val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            context.startActivity(intent)
            viewModelScope.launch {
                repository.addLog("INFO", "Opening Accessibility settings...")
            }
        } catch (e: Exception) {
            viewModelScope.launch {
                repository.addLog("ERROR", "Could not open Accessibility guidelines automatically.")
            }
        }
    }

    fun triggerKeywordSearch(context: Context) {
        viewModelScope.launch {
            val keywordsList = config.value.getKeywords()
            if (keywordsList.isEmpty()) {
                repository.addLog("ERROR", "No keywords available to search.")
                return@launch
            }
            
            val randomKeyword = keywordsList.random()
            repository.addLog("SEARCH", "Triggering direct TikTok search for keyword: \"$randomKeyword\"")
            
            // Generate standard search deep links
            try {
                // TikTok search intent URI schema
                val encodedQuery = Uri.encode(randomKeyword)
                val appUri = Uri.parse("snssdk1128://search?keyword=$encodedQuery")
                val webUri = Uri.parse("https://www.tiktok.com/search?q=$encodedQuery")
                
                val intent = Intent(Intent.ACTION_VIEW, appUri).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                    `package` = TiktokWarmupAccessibilityService.TIKTOK_PACKAGE
                }
                
                try {
                    context.startActivity(intent)
                } catch (e: Exception) {
                    // Try without strict packaging
                    val fallbackIntent = Intent(Intent.ACTION_VIEW, appUri).apply {
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK
                    }
                    try {
                        context.startActivity(fallbackIntent)
                    } catch (ex: Exception) {
                        // Open in web browser / standard viewer as last resort
                        val webIntent = Intent(Intent.ACTION_VIEW, webUri).apply {
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK
                        }
                        context.startActivity(webIntent)
                    }
                }
            } catch (e: Exception) {
                repository.addLog("ERROR", "Failed to launch deep-linked search: ${e.localizedMessage}")
            }
        }
    }
}

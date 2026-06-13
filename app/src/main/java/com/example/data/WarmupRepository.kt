package com.example.data

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

class WarmupRepository(private val dao: WarmupDao) {
    val config: Flow<WarmupConfig> = dao.getConfigFlow().map { it ?: WarmupConfig() }
    val logs: Flow<List<WarmupLog>> = dao.getLogsFlow()

    suspend fun getDirectConfig(): WarmupConfig {
        return dao.getConfig() ?: WarmupConfig()
    }

    suspend fun updateConfig(newConfig: WarmupConfig) {
        dao.insertOrUpdateConfig(newConfig)
    }

    suspend fun addLog(actionType: String, message: String) {
        dao.insertLog(WarmupLog(actionType = actionType, message = message))
    }

    suspend fun clearLogs() {
        dao.clearLogs()
    }
}

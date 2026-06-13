package com.example.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface WarmupDao {
    @Query("SELECT * FROM warmup_config WHERE id = 1 LIMIT 1")
    fun getConfigFlow(): Flow<WarmupConfig?>

    @Query("SELECT * FROM warmup_config WHERE id = 1 LIMIT 1")
    suspend fun getConfig(): WarmupConfig?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertOrUpdateConfig(config: WarmupConfig)

    @Query("SELECT * FROM warmup_logs ORDER BY timestamp DESC LIMIT 200")
    fun getLogsFlow(): Flow<List<WarmupLog>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertLog(log: WarmupLog)

    @Query("DELETE FROM warmup_logs")
    suspend fun clearLogs()
}

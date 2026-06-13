package com.example.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(entities = [WarmupConfig::class, WarmupLog::class], version = 1, exportSchema = false)
abstract class WarmupDatabase : RoomDatabase() {
    abstract fun warmupDao(): WarmupDao

    companion object {
        @Volatile
        private var INSTANCE: WarmupDatabase? = null

        fun getDatabase(context: Context): WarmupDatabase {
            return INSTANCE ?: synchronized(this) {
                val instance = Room.databaseBuilder(
                    context.applicationContext,
                    WarmupDatabase::class.java,
                    "warmup_database"
                )
                .fallbackToDestructiveMigration()
                .build()
                INSTANCE = instance
                instance
            }
        }
    }
}

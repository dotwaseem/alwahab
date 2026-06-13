package com.example.data

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "warmup_config")
data class WarmupConfig(
    @PrimaryKey val id: Int = 1,
    val niche: String = "True Crime",
    val keywordsString: String = "true crime, unsolved mystery, cold case, crime documentary, mysterious cold cases, unsolved murders",
    val commentsString: String = "This is keeping me up at night.\nCan't believe this actually happened...\nIncredible presentation of the details!\nFollowing for part 2.\nTruly fascinating, what are your theories?",
    val likeRate: Int = 60, // 60% chance to like
    val commentRate: Int = 20, // 20% chance to comment
    val shareRate: Int = 10,  // 10% chance to copy link/share
    val minWatchSeconds: Int = 10,
    val maxWatchSeconds: Int = 30,
    val isRunning: Boolean = false
) {
    fun getKeywords(): List<String> {
        return keywordsString.split(",")
            .map { it.trim() }
            .filter { it.isNotEmpty() }
    }

    fun getComments(): List<String> {
        return commentsString.split("\n")
            .map { it.trim() }
            .filter { it.isNotEmpty() }
    }
}

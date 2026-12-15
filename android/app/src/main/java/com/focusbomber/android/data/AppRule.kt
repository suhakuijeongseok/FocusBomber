package com.focusbomber.android.data

data class AppRule(
    val packageName: String,
    val label: String,
    val limitMinutes: Int,
    val enabled: Boolean = true,
)

data class LaunchableApp(
    val packageName: String,
    val label: String,
)

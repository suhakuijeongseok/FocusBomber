package com.focusbomber.android.data

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

class RuleStore(context: Context) {
    private val preferences = context.getSharedPreferences("focus_bomber_rules", Context.MODE_PRIVATE)

    fun load(): List<AppRule> {
        val raw = preferences.getString(KEY_RULES, "[]") ?: "[]"
        return runCatching {
            val array = JSONArray(raw)
            buildList {
                for (index in 0 until array.length()) {
                    val item = array.getJSONObject(index)
                    add(
                        AppRule(
                            packageName = item.getString("packageName"),
                            label = item.getString("label"),
                            limitMinutes = item.getInt("limitMinutes"),
                            enabled = item.optBoolean("enabled", true),
                        ),
                    )
                }
            }
        }.getOrDefault(emptyList())
    }

    fun save(rules: List<AppRule>) {
        val array = JSONArray()
        rules.forEach { rule ->
            array.put(
                JSONObject()
                    .put("packageName", rule.packageName)
                    .put("label", rule.label)
                    .put("limitMinutes", rule.limitMinutes)
                    .put("enabled", rule.enabled),
            )
        }
        preferences.edit().putString(KEY_RULES, array.toString()).apply()
    }

    fun extendToday(packageName: String, minutes: Int) {
        preferences.edit().putLong(extensionKey(packageName), System.currentTimeMillis() + minutes * 60_000L).apply()
    }

    fun isTemporarilyExtended(packageName: String): Boolean =
        preferences.getLong(extensionKey(packageName), 0L) > System.currentTimeMillis()

    private fun extensionKey(packageName: String) = "extension:$packageName"

    companion object {
        private const val KEY_RULES = "rules"
    }
}

package com.aturkas.app.data

import android.content.Context
import com.aturkas.app.model.AllocationPercentages
import com.aturkas.app.model.AturKasConfig
import com.aturkas.app.model.KasTransaction
import com.aturkas.app.model.TransactionType
import com.aturkas.app.model.ZakatMode
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class AturKasStore(context: Context) {
    private val prefs = context.getSharedPreferences("aturkas_prefs_v1", Context.MODE_PRIVATE)

    fun loadDarkTheme(): Boolean = prefs.getBoolean("dark_theme", false)

    fun saveDarkTheme(enabled: Boolean) {
        prefs.edit().putBoolean("dark_theme", enabled).apply()
    }

    fun loadConfig(): AturKasConfig {
        val raw = prefs.getString("config_json", null) ?: return AturKasConfig()
        return try {
            val obj = JSONObject(raw)
            val pctObj = obj.optJSONObject("percentages") ?: JSONObject()
            AturKasConfig(
                percentages = AllocationPercentages(
                    tabungan = pctObj.optDouble("tabungan", 20.0),
                    belanja = pctObj.optDouble("belanja", 40.0),
                    uangJalan = pctObj.optDouble("uangJalan", 17.5),
                    istri = pctObj.optDouble("istri", 20.0),
                    zakat = pctObj.optDouble("zakat", 2.5)
                ),
                zakatMode = ZakatMode.fromKey(obj.optString("zakatMode", "bruto"))
            )
        } catch (_: Exception) {
            AturKasConfig()
        }
    }

    fun saveConfig(config: AturKasConfig) {
        val pct = JSONObject().apply {
            put("tabungan", config.percentages.tabungan)
            put("belanja", config.percentages.belanja)
            put("uangJalan", config.percentages.uangJalan)
            put("istri", config.percentages.istri)
            put("zakat", config.percentages.zakat)
        }
        val obj = JSONObject().apply {
            put("percentages", pct)
            put("zakatMode", config.zakatMode.storageKey)
        }
        prefs.edit().putString("config_json", obj.toString()).apply()
    }

    fun loadTransactions(): List<KasTransaction> {
        val raw = prefs.getString("transactions_json", null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    add(
                        KasTransaction(
                            id = o.optString("id"),
                            date = o.optString("date"),
                            type = TransactionType.fromKey(o.optString("type")),
                            category = o.optString("category", "belanja"),
                            title = o.optString("title"),
                            amount = o.optLong("amount", 0L),
                            notes = o.optString("notes", ""),
                            createdAt = o.optString("createdAt", ""),
                            updatedAt = o.optString("updatedAt", "")
                        )
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun saveTransactions(list: List<KasTransaction>) {
        val arr = JSONArray()
        for (tx in list) {
            arr.put(
                JSONObject().apply {
                    put("id", tx.id)
                    put("date", tx.date)
                    put("type", tx.type.storageKey)
                    put("category", tx.category)
                    put("title", tx.title)
                    put("amount", tx.amount)
                    put("notes", tx.notes)
                    put("createdAt", tx.createdAt)
                    put("updatedAt", tx.updatedAt)
                }
            )
        }
        prefs.edit().putString("transactions_json", arr.toString()).apply()
    }

    fun exportBackupJson(config: AturKasConfig, transactions: List<KasTransaction>): String {
        val nowIso = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).format(Date())
        val pct = JSONObject().apply {
            put("tabungan", config.percentages.tabungan)
            put("belanja", config.percentages.belanja)
            put("uangJalan", config.percentages.uangJalan)
            put("istri", config.percentages.istri)
            put("zakat", config.percentages.zakat)
        }
        val cfgObj = JSONObject().apply {
            put("percentages", pct)
            put("zakatMode", config.zakatMode.storageKey)
        }
        val arr = JSONArray()
        for (tx in transactions) {
            arr.put(
                JSONObject().apply {
                    put("id", tx.id)
                    put("date", tx.date)
                    put("type", tx.type.storageKey)
                    put("category", tx.category)
                    put("title", tx.title)
                    put("amount", tx.amount)
                    put("notes", tx.notes)
                    put("createdAt", tx.createdAt)
                    put("updatedAt", tx.updatedAt)
                }
            )
        }
        return JSONObject().apply {
            put("app", "AturKas")
            put("version", 1)
            put("exportedAt", nowIso)
            put("config", cfgObj)
            put("transactions", arr)
        }.toString(2)
    }

    fun importBackupJson(jsonText: String): Pair<AturKasConfig?, List<KasTransaction>> {
        val root = JSONObject(jsonText)
        val arr = root.getJSONArray("transactions")
        val txs = buildList {
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                add(
                    KasTransaction(
                        id = o.optString("id"),
                        date = o.optString("date"),
                        type = TransactionType.fromKey(o.optString("type")),
                        category = o.optString("category", "belanja"),
                        title = o.optString("title"),
                        amount = o.optLong("amount", 0L),
                        notes = o.optString("notes", ""),
                        createdAt = o.optString("createdAt", ""),
                        updatedAt = o.optString("updatedAt", "")
                    )
                )
            }
        }
        val cfgObj = root.optJSONObject("config")
        val cfg = if (cfgObj != null) {
            val pctObj = cfgObj.optJSONObject("percentages") ?: JSONObject()
            AturKasConfig(
                percentages = AllocationPercentages(
                    tabungan = pctObj.optDouble("tabungan", 20.0),
                    belanja = pctObj.optDouble("belanja", 40.0),
                    uangJalan = pctObj.optDouble("uangJalan", 17.5),
                    istri = pctObj.optDouble("istri", 20.0),
                    zakat = pctObj.optDouble("zakat", 2.5)
                ),
                zakatMode = ZakatMode.fromKey(cfgObj.optString("zakatMode", "bruto"))
            )
        } else {
            null
        }
        return cfg to txs
    }
}

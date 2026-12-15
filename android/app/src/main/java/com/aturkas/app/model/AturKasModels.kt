package com.aturkas.app.model

import java.text.NumberFormat
import java.util.Locale
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToLong

enum class AllocationKey(
    val storageKey: String,
    val label: String,
    val colorHex: Long
) {
    TABUNGAN("tabungan", "Tabungan", 0xFF1D4ED8),
    BELANJA("belanja", "Belanja", 0xFF0F766E),
    UANG_JALAN("uangJalan", "Uang Jalan", 0xFFD97706),
    ISTRI("istri", "Istri", 0xFF7C3AED),
    ZAKAT("zakat", "Zakat", 0xFF15803D);

    companion object {
        fun fromKey(raw: String): AllocationKey {
            return entries.firstOrNull { it.storageKey == raw } ?: BELANJA
        }
    }
}

enum class ZakatMode(val storageKey: String, val label: String) {
    BRUTO("bruto", "Bruto (dari total pemasukan)"),
    NETO("neto", "Neto (setelah belanja pokok)");

    companion object {
        fun fromKey(raw: String): ZakatMode {
            return if (raw == "neto") NETO else BRUTO
        }
    }
}

enum class TransactionType(val storageKey: String, val label: String) {
    PEMASUKAN("pemasukan", "Pemasukan"),
    PENGELUARAN("pengeluaran", "Pengeluaran");

    companion object {
        fun fromKey(raw: String): TransactionType {
            return if (raw == "pemasukan") PEMASUKAN else PENGELUARAN
        }
    }
}

enum class BudgetStatus(val label: String) {
    AMAN("Aman"),
    MENDEKATI("Mendekati Batas"),
    MELEBIHI("Melebihi")
}

data class AllocationPercentages(
    val tabungan: Double = 20.0,
    val belanja: Double = 40.0,
    val uangJalan: Double = 17.5,
    val istri: Double = 20.0,
    val zakat: Double = 2.5
) {
    fun get(key: AllocationKey): Double = when (key) {
        AllocationKey.TABUNGAN -> tabungan
        AllocationKey.BELANJA -> belanja
        AllocationKey.UANG_JALAN -> uangJalan
        AllocationKey.ISTRI -> istri
        AllocationKey.ZAKAT -> zakat
    }

    fun updated(key: AllocationKey, value: Double): AllocationPercentages {
        val clean = ((value.coerceIn(0.0, 100.0)) * 100.0).roundToLong() / 100.0
        return when (key) {
            AllocationKey.TABUNGAN -> copy(tabungan = clean)
            AllocationKey.BELANJA -> copy(belanja = clean)
            AllocationKey.UANG_JALAN -> copy(uangJalan = clean)
            AllocationKey.ISTRI -> copy(istri = clean)
            AllocationKey.ZAKAT -> copy(zakat = clean)
        }
    }

    fun sum(): Double {
        val raw = tabungan + belanja + uangJalan + istri + zakat
        return (raw * 100.0).roundToLong() / 100.0
    }

    fun isValidTotal(): Boolean = abs(sum() - 100.0) < 0.01
}

data class AturKasConfig(
    val percentages: AllocationPercentages = AllocationPercentages(),
    val zakatMode: ZakatMode = ZakatMode.BRUTO
)

data class KasTransaction(
    val id: String,
    val date: String, // YYYY-MM-DD
    val type: TransactionType,
    val category: String, // "pemasukan_umum" atau AllocationKey.storageKey
    val title: String,
    val amount: Long,
    val notes: String = "",
    val createdAt: String = "",
    val updatedAt: String = ""
)

data class AllocationPreset(
    val id: String,
    val name: String,
    val description: String,
    val percentages: AllocationPercentages
)

val DEFAULT_PRESETS = listOf(
    AllocationPreset(
        id = "standar-keluarga",
        name = "Standar Keluarga",
        description = "Seimbang antara belanja rumah tangga, istri, tabungan, dan zakat.",
        percentages = AllocationPercentages(20.0, 40.0, 17.5, 20.0, 2.5)
    ),
    AllocationPreset(
        id = "fokus-tabungan",
        name = "Fokus Tabungan",
        description = "Memperbesar porsi dana darurat dan tabungan keluarga.",
        percentages = AllocationPercentages(35.0, 32.5, 15.0, 15.0, 2.5)
    ),
    AllocationPreset(
        id = "prioritas-belanja",
        name = "Prioritas Belanja Pokok",
        description = "Mengutamakan kebutuhan pokok harian keluarga.",
        percentages = AllocationPercentages(12.5, 52.5, 15.0, 17.5, 2.5)
    )
)

fun computeAllocations(
    income: Long,
    percentages: AllocationPercentages,
    zakatMode: ZakatMode
): Map<AllocationKey, Long> {
    val cleanIncome = max(0L, income)
    val tabungan = ((cleanIncome * percentages.tabungan) / 100.0).roundToLong()
    val belanja = ((cleanIncome * percentages.belanja) / 100.0).roundToLong()
    val uangJalan = ((cleanIncome * percentages.uangJalan) / 100.0).roundToLong()
    val istri = ((cleanIncome * percentages.istri) / 100.0).roundToLong()
    val zakatBase = if (zakatMode == ZakatMode.NETO) {
        max(0L, cleanIncome - belanja)
    } else {
        cleanIncome
    }
    val zakat = ((zakatBase * percentages.zakat) / 100.0).roundToLong()

    return mapOf(
        AllocationKey.TABUNGAN to tabungan,
        AllocationKey.BELANJA to belanja,
        AllocationKey.UANG_JALAN to uangJalan,
        AllocationKey.ISTRI to istri,
        AllocationKey.ZAKAT to zakat
    )
}

fun getBudgetStatus(target: Long, used: Long): BudgetStatus {
    if (target <= 0L) {
        return if (used > 0L) BudgetStatus.MELEBIHI else BudgetStatus.AMAN
    }
    val ratio = used.toDouble() / target.toDouble()
    return when {
        ratio > 1.0 -> BudgetStatus.MELEBIHI
        ratio >= 0.8 -> BudgetStatus.MENDEKATI
        else -> BudgetStatus.AMAN
    }
}

private val rupiahLocale = Locale("id", "ID")

fun formatRupiahId(amount: Long): String {
    val formatter = NumberFormat.getNumberInstance(rupiahLocale)
    val absStr = formatter.format(abs(amount))
    return if (amount < 0) "-Rp $absStr" else "Rp $absStr"
}

fun formatPercentId(value: Double): String {
    return if (value % 1.0 == 0.0) {
        "${value.toInt()}%"
    } else {
        String.format(rupiahLocale, "%.2f%%", value).replace(",00%", "%")
    }
}

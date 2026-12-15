package com.aturkas.app.ui

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Book
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.LockOpen
import androidx.compose.material.icons.filled.PieChart
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Upload
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.aturkas.app.data.AturKasStore
import com.aturkas.app.model.AllocationKey
import com.aturkas.app.model.AllocationPercentages
import com.aturkas.app.model.AllocationPreset
import com.aturkas.app.model.AturKasConfig
import com.aturkas.app.model.BudgetStatus
import com.aturkas.app.model.DEFAULT_PRESETS
import com.aturkas.app.model.KasTransaction
import com.aturkas.app.model.TransactionType
import com.aturkas.app.model.ZakatMode
import com.aturkas.app.model.computeAllocations
import com.aturkas.app.model.formatPercentId
import com.aturkas.app.model.formatRupiahId
import com.aturkas.app.model.getBudgetStatus
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

private enum class AturKasNavTab(val label: String) {
    RINGKASAN("Ringkasan"),
    BUKU_KAS("Buku Kas"),
    SIMULASI("Alokasi"),
    CADANGAN("Cadangan")
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AturKasApp(
    store: AturKasStore,
    darkTheme: Boolean,
    onToggleDarkTheme: (Boolean) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val snackbarHostState = remember { SnackbarHostState() }

    var currentTab by remember { mutableStateOf(AturKasNavTab.RINGKASAN) }
    var config by remember { mutableStateOf(store.loadConfig()) }
    var transactions by remember { mutableStateOf(store.loadTransactions()) }
    var selectedPeriod by remember { mutableStateOf("semua") }

    var showTxDialog by remember { mutableStateOf(false) }
    var editingTx by remember { mutableStateOf<KasTransaction?>(null) }
    var presetType by remember { mutableStateOf(TransactionType.PENGELUARAN) }
    var presetCategory by remember { mutableStateOf(AllocationKey.BELANJA.storageKey) }
    var presetTitle by remember { mutableStateOf("") }

    var pendingImportPayload by remember {
        mutableStateOf<Pair<AturKasConfig?, List<KasTransaction>>?>(null)
    }

    val saveAll = { nextTxs: List<KasTransaction>, nextCfg: AturKasConfig ->
        transactions = nextTxs
        config = nextCfg
        store.saveTransactions(nextTxs)
        store.saveConfig(nextCfg)
    }

    val exportJsonLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("application/json")
    ) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        try {
            val content = store.exportBackupJson(config, transactions)
            context.contentResolver.openOutputStream(uri)?.use { out ->
                out.write(content.toByteArray(Charsets.UTF_8))
            }
            scope.launch { snackbarHostState.showSnackbar("Cadangan JSON berhasil disimpan.") }
        } catch (_: Exception) {
            scope.launch { snackbarHostState.showSnackbar("Gagal menyimpan file JSON.") }
        }
    }

    val exportCsvLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("text/csv")
    ) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        try {
            val header = "Tanggal,Jenis,Pos Alokasi,Keterangan,Nominal (Rp),Catatan\n"
            val rows = transactions.joinToString("\n") { tx ->
                val catLabel = if (tx.category == "pemasukan_umum") "Pemasukan" else AllocationKey.fromKey(tx.category).label
                listOf(
                    tx.date,
                    tx.type.label,
                    catLabel,
                    tx.title,
                    tx.amount.toString(),
                    tx.notes
                ).joinToString(",") { cell -> "\"${cell.replace("\"", "\"\"")}\"" }
            }
            context.contentResolver.openOutputStream(uri)?.use { out ->
                out.write(("\uFEFF$header$rows").toByteArray(Charsets.UTF_8))
            }
            scope.launch { snackbarHostState.showSnackbar("Laporan CSV berhasil diekspor.") }
        } catch (_: Exception) {
            scope.launch { snackbarHostState.showSnackbar("Gagal mengekspor CSV.") }
        }
    }

    val importJsonLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        try {
            val text = context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
                ?: throw IllegalStateException("File kosong")
            val parsed = store.importBackupJson(text)
            pendingImportPayload = parsed
        } catch (_: Exception) {
            scope.launch { snackbarHostState.showSnackbar("Format file aturkas-backup.json tidak valid.") }
        }
    }

    Scaffold(
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = "AturKas",
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "Keuangan Pribadi & Keluarga",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                },
                actions = {
                    IconButton(onClick = { onToggleDarkTheme(!darkTheme) }) {
                        Icon(
                            imageVector = if (darkTheme) Icons.Filled.LightMode else Icons.Filled.DarkMode,
                            contentDescription = if (darkTheme) "Mode Terang" else "Mode Gelap"
                        )
                    }
                }
            )
        },
        floatingActionButton = {
            if (currentTab == AturKasNavTab.RINGKASAN || currentTab == AturKasNavTab.BUKU_KAS) {
                FloatingActionButton(
                    onClick = {
                        editingTx = null
                        presetType = TransactionType.PENGELUARAN
                        presetCategory = AllocationKey.BELANJA.storageKey
                        presetTitle = ""
                        showTxDialog = true
                    }
                ) {
                    Icon(Icons.Filled.Add, contentDescription = "Catat Transaksi")
                }
            }
        },
        bottomBar = {
            NavigationBar {
                NavigationBarItem(
                    selected = currentTab == AturKasNavTab.RINGKASAN,
                    onClick = { currentTab = AturKasNavTab.RINGKASAN },
                    icon = { Icon(Icons.Filled.AccountBalanceWallet, null) },
                    label = { Text(AturKasNavTab.RINGKASAN.label) }
                )
                NavigationBarItem(
                    selected = currentTab == AturKasNavTab.BUKU_KAS,
                    onClick = { currentTab = AturKasNavTab.BUKU_KAS },
                    icon = { Icon(Icons.Filled.Book, null) },
                    label = { Text(AturKasNavTab.BUKU_KAS.label) }
                )
                NavigationBarItem(
                    selected = currentTab == AturKasNavTab.SIMULASI,
                    onClick = { currentTab = AturKasNavTab.SIMULASI },
                    icon = { Icon(Icons.Filled.PieChart, null) },
                    label = { Text(AturKasNavTab.SIMULASI.label) }
                )
                NavigationBarItem(
                    selected = currentTab == AturKasNavTab.CADANGAN,
                    onClick = { currentTab = AturKasNavTab.CADANGAN },
                    icon = { Icon(Icons.Filled.Settings, null) },
                    label = { Text(AturKasNavTab.CADANGAN.label) }
                )
            }
        }
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            when (currentTab) {
                AturKasNavTab.RINGKASAN -> RingkasanScreen(
                    transactions = transactions,
                    config = config,
                    selectedPeriod = selectedPeriod,
                    onChangePeriod = { selectedPeriod = it },
                    onQuickAction = { type, category, title ->
                        editingTx = null
                        presetType = type
                        presetCategory = category
                        presetTitle = title
                        showTxDialog = true
                    },
                    onSeedExamples = {
                        val todayYm = SimpleDateFormat("yyyy-MM", Locale.US).format(Date())
                        val nowIso = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).format(Date())
                        val sample = listOf(
                            KasTransaction(UUID.randomUUID().toString(), "$todayYm-01", TransactionType.PEMASUKAN, "pemasukan_umum", "Pendapatan Bulanan Keluarga", 7500000L, "Pemasukan utama", nowIso, nowIso),
                            KasTransaction(UUID.randomUUID().toString(), "$todayYm-02", TransactionType.PENGELUARAN, AllocationKey.TABUNGAN.storageKey, "Setoran Tabungan", 1500000L, "Rekening tabungan", nowIso, nowIso),
                            KasTransaction(UUID.randomUUID().toString(), "$todayYm-03", TransactionType.PENGELUARAN, AllocationKey.ISTRI.storageKey, "Penyaluran Jatah Istri", 1500000L, "Jatah bulanan", nowIso, nowIso),
                            KasTransaction(UUID.randomUUID().toString(), "$todayYm-04", TransactionType.PENGELUARAN, AllocationKey.BELANJA.storageKey, "Belanja Kebutuhan Pokok", 1850000L, "Sembako & dapur", nowIso, nowIso),
                            KasTransaction(UUID.randomUUID().toString(), "$todayYm-05", TransactionType.PENGELUARAN, AllocationKey.UANG_JALAN.storageKey, "BBM & Uang Jalan", 650000L, "Transport harian", nowIso, nowIso),
                            KasTransaction(UUID.randomUUID().toString(), "$todayYm-06", TransactionType.PENGELUARAN, AllocationKey.ZAKAT.storageKey, "Penyaluran Zakat 2,5%", 187500L, "Zakat bulanan", nowIso, nowIso)
                        )
                        saveAll(sample, config)
                    }
                )

                AturKasNavTab.BUKU_KAS -> BukuKasScreen(
                    transactions = transactions,
                    onEditTx = { tx ->
                        editingTx = tx
                        showTxDialog = true
                    },
                    onDeleteTx = { id ->
                        saveAll(transactions.filterNot { it.id == id }, config)
                    },
                    onExportCsv = {
                        val dateStr = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
                        exportCsvLauncher.launch("AturKas-BukuKas-$dateStr.csv")
                    }
                )

                AturKasNavTab.SIMULASI -> AlokasiSimulasiScreen(
                    config = config,
                    onSaveConfig = { nextCfg ->
                        saveAll(transactions, nextCfg)
                        scope.launch { snackbarHostState.showSnackbar("Pengaturan alokasi disimpan.") }
                    }
                )

                AturKasNavTab.CADANGAN -> CadanganScreen(
                    transactionCount = transactions.size,
                    darkTheme = darkTheme,
                    onToggleDarkTheme = onToggleDarkTheme,
                    onExportJson = {
                        exportJsonLauncher.launch("aturkas-backup.json")
                    },
                    onImportJson = {
                        importJsonLauncher.launch(arrayOf("application/json", "*/*"))
                    }
                )
            }
        }
    }

    if (showTxDialog) {
        TxEditorDialog(
            initial = editingTx,
            defaultType = presetType,
            defaultCategory = presetCategory,
            defaultTitle = presetTitle,
            onDismiss = { showTxDialog = false },
            onSave = { tx ->
                val exists = transactions.any { it.id == tx.id }
                val next = if (exists) {
                    transactions.map { if (it.id == tx.id) tx else it }
                } else {
                    listOf(tx) + transactions
                }
                saveAll(next, config)
                showTxDialog = false
            }
        )
    }

    pendingImportPayload?.let { payload ->
        AlertDialog(
            onDismissRequest = { pendingImportPayload = null },
            title = { Text("Pulihkan Data dari JSON?") },
            text = {
                Text("Data saat ini (${transactions.size} transaksi) akan diganti dengan ${payload.second.size} transaksi dari file aturkas-backup.json.")
            },
            confirmButton = {
                Button(
                    onClick = {
                        saveAll(payload.second, payload.first ?: config)
                        pendingImportPayload = null
                        scope.launch { snackbarHostState.showSnackbar("Data berhasil dipulihkan.") }
                    }
                ) {
                    Text("Ya, Pulihkan")
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingImportPayload = null }) {
                    Text("Batal")
                }
            }
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RingkasanScreen(
    transactions: List<KasTransaction>,
    config: AturKasConfig,
    selectedPeriod: String,
    onChangePeriod: (String) -> Unit,
    onQuickAction: (TransactionType, String, String) -> Unit,
    onSeedExamples: () -> Unit
) {
    val periods = remember(transactions) {
        val set = linkedSetOf("semua")
        transactions.mapNotNull { it.date.takeIf { d -> d.length >= 7 }?.substring(0, 7) }
            .sortedDescending()
            .forEach { set.add(it) }
        set.toList()
    }
    var periodMenuExpanded by remember { mutableStateOf(false) }

    val filtered = remember(transactions, selectedPeriod) {
        if (selectedPeriod == "semua") transactions
        else transactions.filter { it.date.startsWith(selectedPeriod) }
    }

    val income = filtered.filter { it.type == TransactionType.PEMASUKAN }.sumOf { it.amount }
    val expense = filtered.filter { it.type == TransactionType.PENGELUARAN }.sumOf { it.amount }
    val remaining = income - expense
    val targets = remember(income, config) {
        computeAllocations(income, config.percentages, config.zakatMode)
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Ringkasan Keuangan",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold
                )
                Box {
                    OutlinedButton(onClick = { periodMenuExpanded = true }) {
                        Text(if (selectedPeriod == "semua") "Semua Periode" else selectedPeriod)
                    }
                    DropdownMenu(
                        expanded = periodMenuExpanded,
                        onDismissRequest = { periodMenuExpanded = false }
                    ) {
                        periods.forEach { p ->
                            DropdownMenuItem(
                                text = { Text(if (p == "semua") "Semua Periode" else p) },
                                onClick = {
                                    onChangePeriod(p)
                                    periodMenuExpanded = false
                                }
                            )
                        }
                    }
                }
            }
        }

        if (transactions.isEmpty()) {
            item {
                OutlinedCard(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Belum Ada Catatan Kas", fontWeight = FontWeight.Bold)
                        Text(
                            "Catat pemasukan pertama atau muat contoh data keluarga agar grafik alokasi langsung tampil.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { onQuickAction(TransactionType.PEMASUKAN, "pemasukan_umum", "Pemasukan Baru") }) {
                                Text("Catat Pemasukan")
                            }
                            OutlinedButton(onClick = onSeedExamples) {
                                Text("Isi Contoh Data")
                            }
                        }
                    }
                }
            }
        }

        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                KpiCard("Total Pemasukan", formatRupiahId(income), Color(0xFF15803D))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Box(modifier = Modifier.weight(1f)) {
                        KpiCard("Total Terpakai", formatRupiahId(expense), Color(0xFFD97706))
                    }
                    Box(modifier = Modifier.weight(1f)) {
                        KpiCard(
                            "Sisa Kas",
                            formatRupiahId(remaining),
                            if (remaining < 0) Color(0xFFDC2626) else MaterialTheme.colorScheme.primary
                        )
                    }
                }
            }
        }

        item {
            OutlinedCard(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Aksi Cepat", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedButton(onClick = { onQuickAction(TransactionType.PEMASUKAN, "pemasukan_umum", "Pemasukan") }) {
                            Text("+ Pemasukan")
                        }
                        OutlinedButton(onClick = { onQuickAction(TransactionType.PENGELUARAN, AllocationKey.TABUNGAN.storageKey, "Setoran Tabungan") }) {
                            Text("Catat Setoran Tabungan")
                        }
                        OutlinedButton(onClick = { onQuickAction(TransactionType.PENGELUARAN, AllocationKey.BELANJA.storageKey, "Belanja Pokok") }) {
                            Text("Catat Belanja")
                        }
                        OutlinedButton(onClick = { onQuickAction(TransactionType.PENGELUARAN, AllocationKey.ISTRI.storageKey, "Penyaluran Jatah Istri") }) {
                            Text("Salurkan Jatah Istri")
                        }
                        OutlinedButton(onClick = { onQuickAction(TransactionType.PENGELUARAN, AllocationKey.ZAKAT.storageKey, "Penyaluran Zakat") }) {
                            Text("Salurkan Zakat")
                        }
                    }
                }
            }
        }

        item {
            OutlinedCard(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    Text(
                        text = "Target vs Realisasi 5 Pos",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = "Zakat: ${config.zakatMode.label}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )

                    AllocationKey.entries.forEach { key ->
                        val pct = config.percentages.get(key)
                        val target = targets[key] ?: 0L
                        val used = filtered
                            .filter { it.type == TransactionType.PENGELUARAN && it.category == key.storageKey }
                            .sumOf { it.amount }
                        val status = getBudgetStatus(target, used)
                        val ratio = if (target > 0) (used.toFloat() / target.toFloat()) else if (used > 0) 1f else 0f
                        val statusColor = when (status) {
                            BudgetStatus.AMAN -> Color(0xFF15803D)
                            BudgetStatus.MENDEKATI -> Color(0xFFD97706)
                            BudgetStatus.MELEBIHI -> Color(0xFFDC2626)
                        }

                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = "${key.label} (${formatPercentId(pct)})",
                                    fontWeight = FontWeight.SemiBold,
                                    style = MaterialTheme.typography.bodyMedium
                                )
                                Text(
                                    text = status.label,
                                    color = statusColor,
                                    fontWeight = FontWeight.Bold,
                                    style = MaterialTheme.typography.labelMedium
                                )
                            }
                            LinearProgressIndicator(
                                progress = { ratio.coerceIn(0f, 1f) },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(8.dp)
                                    .clip(RoundedCornerShape(4.dp)),
                                color = if (status == BudgetStatus.AMAN) Color(key.colorHex) else statusColor
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = "Terpakai: ${formatRupiahId(used)}",
                                    style = MaterialTheme.typography.labelSmall,
                                    fontFamily = FontFamily.Monospace
                                )
                                Text(
                                    text = "Target: ${formatRupiahId(target)}",
                                    style = MaterialTheme.typography.labelSmall,
                                    fontFamily = FontFamily.Monospace,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
            }
        }

        item {
            OutlinedCard(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        text = "Diagram Komposisi Alokasi (100%)",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        Canvas(modifier = Modifier.size(120.dp)) {
                            var startAngle = -90f
                            AllocationKey.entries.forEach { key ->
                                val sweep = (config.percentages.get(key).toFloat() / 100f) * 360f
                                drawArc(
                                    color = Color(key.colorHex),
                                    startAngle = startAngle,
                                    sweepAngle = sweep,
                                    useCenter = false,
                                    style = Stroke(width = 24f, cap = StrokeCap.Butt)
                                )
                                startAngle += sweep
                            }
                        }
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            AllocationKey.entries.forEach { key ->
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Box(
                                        modifier = Modifier
                                            .size(10.dp)
                                            .clip(CircleShape)
                                            .background(Color(key.colorHex))
                                    )
                                    Text(
                                        text = "${key.label}: ${formatPercentId(config.percentages.get(key))}",
                                        style = MaterialTheme.typography.bodySmall,
                                        fontFamily = FontFamily.Monospace
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun KpiCard(title: String, value: String, accent: Color) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Text(
                text = title,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = value,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                fontFamily = FontFamily.Monospace,
                color = accent
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BukuKasScreen(
    transactions: List<KasTransaction>,
    onEditTx: (KasTransaction) -> Unit,
    onDeleteTx: (String) -> Unit,
    onExportCsv: () -> Unit
) {
    var query by remember { mutableStateOf("") }
    var typeFilter by remember { mutableStateOf<TransactionType?>(null) }
    var txToDelete by remember { mutableStateOf<KasTransaction?>(null) }

    val filtered = remember(transactions, query, typeFilter) {
        val q = query.trim().lowercase()
        transactions
            .sortedByDescending { it.date }
            .filter { tx ->
                if (typeFilter != null && tx.type != typeFilter) return@filter false
                if (q.isEmpty()) return@filter true
                tx.title.lowercase().contains(q) || tx.notes.lowercase().contains(q)
            }
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.fillMaxSize()
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Buku Kas", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                OutlinedButton(onClick = onExportCsv) {
                    Icon(Icons.Filled.Download, null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Ekspor CSV")
                }
            }
        }

        item {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text("Cari keterangan transaksi...") },
                leadingIcon = { Icon(Icons.Filled.Search, null) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
        }

        item {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = typeFilter == null,
                    onClick = { typeFilter = null },
                    label = { Text("Semua") }
                )
                FilterChip(
                    selected = typeFilter == TransactionType.PEMASUKAN,
                    onClick = { typeFilter = TransactionType.PEMASUKAN },
                    label = { Text("Pemasukan") }
                )
                FilterChip(
                    selected = typeFilter == TransactionType.PENGELUARAN,
                    onClick = { typeFilter = TransactionType.PENGELUARAN },
                    label = { Text("Pengeluaran") }
                )
            }
        }

        if (filtered.isEmpty()) {
            item {
                Text(
                    text = "Belum ada transaksi yang cocok.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(vertical = 24.dp)
                )
            }
        } else {
            items(filtered, key = { it.id }) { tx ->
                OutlinedCard(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(14.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(tx.title, fontWeight = FontWeight.SemiBold)
                            val catName = if (tx.category == "pemasukan_umum") "Pemasukan" else AllocationKey.fromKey(tx.category).label
                            Text(
                                text = "${tx.date} · $catName",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = (if (tx.type == TransactionType.PEMASUKAN) "+" else "-") + formatRupiahId(tx.amount),
                                fontWeight = FontWeight.Bold,
                                fontFamily = FontFamily.Monospace,
                                color = if (tx.type == TransactionType.PEMASUKAN) Color(0xFF15803D) else MaterialTheme.colorScheme.onSurface
                            )
                        }
                        Row {
                            IconButton(onClick = { onEditTx(tx) }) {
                                Icon(Icons.Filled.Edit, contentDescription = "Edit")
                            }
                            IconButton(onClick = { txToDelete = tx }) {
                                Icon(Icons.Filled.Delete, contentDescription = "Hapus", tint = MaterialTheme.colorScheme.error)
                            }
                        }
                    }
                }
            }
        }
    }

    txToDelete?.let { target ->
        AlertDialog(
            onDismissRequest = { txToDelete = null },
            title = { Text("Hapus Transaksi?") },
            text = { Text("Transaksi \"${target.title}\" (${formatRupiahId(target.amount)}) akan dihapus permanen.") },
            confirmButton = {
                Button(onClick = {
                    onDeleteTx(target.id)
                    txToDelete = null
                }) {
                    Text("Ya, Hapus")
                }
            },
            dismissButton = {
                TextButton(onClick = { txToDelete = null }) {
                    Text("Batal")
                }
            }
        )
    }
}

@Composable
private fun AlokasiSimulasiScreen(
    config: AturKasConfig,
    onSaveConfig: (AturKasConfig) -> Unit
) {
    var isEditing by remember { mutableStateOf(false) }
    var draftPct by remember(config) { mutableStateOf(config.percentages) }
    var draftZakatMode by remember(config) { mutableStateOf(config.zakatMode) }
    var editError by remember { mutableStateOf<String?>(null) }
    var pendingPreset by remember { mutableStateOf<AllocationPreset?>(null) }

    var simIncomeInput by remember { mutableStateOf("6000000") }
    val simIncome = simIncomeInput.toLongOrNull() ?: 0L

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        OutlinedCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(if (isEditing) Icons.Filled.LockOpen else Icons.Filled.Lock, null)
                        Text("Alokasi Persentase", fontWeight = FontWeight.Bold)
                    }
                    if (!isEditing) {
                        OutlinedButton(onClick = {
                            draftPct = config.percentages
                            draftZakatMode = config.zakatMode
                            editError = null
                            isEditing = true
                        }) {
                            Text("Ubah Persentase")
                        }
                    } else {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            TextButton(onClick = {
                                draftPct = config.percentages
                                draftZakatMode = config.zakatMode
                                editError = null
                                isEditing = false
                            }) {
                                Text("Batal")
                            }
                            Button(onClick = {
                                if (!draftPct.isValidTotal()) {
                                    editError = "Total saat ini ${formatPercentId(draftPct.sum())}. Wajib tepat 100%."
                                } else {
                                    editError = null
                                    onSaveConfig(AturKasConfig(draftPct, draftZakatMode))
                                    isEditing = false
                                }
                            }) {
                                Text("Simpan")
                            }
                        }
                    }
                }

                editError?.let {
                    Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                }

                AllocationKey.entries.forEach { key ->
                    val currentVal = (if (isEditing) draftPct else config.percentages).get(key)
                    var textVal by remember(isEditing, currentVal) { mutableStateOf(currentVal.toString()) }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(key.label, fontWeight = FontWeight.Medium)
                        OutlinedTextField(
                            value = textVal,
                            onValueChange = { raw ->
                                textVal = raw
                                val num = raw.replace(",", ".").toDoubleOrNull()
                                if (num != null) {
                                    draftPct = draftPct.updated(key, num)
                                }
                            },
                            enabled = isEditing,
                            singleLine = true,
                            suffix = { Text("%") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            modifier = Modifier.width(120.dp)
                        )
                    }
                }

                Text(
                    text = "Total: ${formatPercentId(if (isEditing) draftPct.sum() else config.percentages.sum())}",
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace
                )

                HorizontalDivider()
                Text("Metode Perhitungan Zakat", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = (if (isEditing) draftZakatMode else config.zakatMode) == ZakatMode.BRUTO,
                        onClick = { if (isEditing) draftZakatMode = ZakatMode.BRUTO },
                        enabled = isEditing,
                        label = { Text("Bruto") }
                    )
                    FilterChip(
                        selected = (if (isEditing) draftZakatMode else config.zakatMode) == ZakatMode.NETO,
                        onClick = { if (isEditing) draftZakatMode = ZakatMode.NETO },
                        enabled = isEditing,
                        label = { Text("Neto (setelah belanja)") }
                    )
                }
            }
        }

        OutlinedCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Preset Rasio Cepat", fontWeight = FontWeight.Bold)
                DEFAULT_PRESETS.forEach { preset ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(preset.name, fontWeight = FontWeight.SemiBold)
                            Text(
                                preset.description,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        OutlinedButton(onClick = { pendingPreset = preset }) {
                            Text("Terapkan")
                        }
                    }
                }
            }
        }

        OutlinedCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Simulasi & Proyeksi 12 Bulan", fontWeight = FontWeight.Bold)
                OutlinedTextField(
                    value = simIncomeInput,
                    onValueChange = { simIncomeInput = it.filter { ch -> ch.isDigit() } },
                    label = { Text("Simulasi Pemasukan Bulanan (Rp)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                val activePct = if (isEditing) draftPct else config.percentages
                val activeZakat = if (isEditing) draftZakatMode else config.zakatMode
                val simAlloc = computeAllocations(simIncome, activePct, activeZakat)

                AllocationKey.entries.forEach { key ->
                    val oneMonth = simAlloc[key] ?: 0L
                    val twelveMonths = oneMonth * 12
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(key.label, fontWeight = FontWeight.Medium)
                        Column(horizontalAlignment = Alignment.End) {
                            Text("1 bln: ${formatRupiahId(oneMonth)}", style = MaterialTheme.typography.bodySmall, fontFamily = FontFamily.Monospace)
                            Text("12 bln: ${formatRupiahId(twelveMonths)}", fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace, color = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
            }
        }
    }

    pendingPreset?.let { preset ->
        AlertDialog(
            onDismissRequest = { pendingPreset = null },
            title = { Text("Terapkan Preset \"${preset.name}\"?") },
            text = {
                Text("Persentase alokasi akan diubah ke Tabungan ${formatPercentId(preset.percentages.tabungan)}, Belanja ${formatPercentId(preset.percentages.belanja)}, Uang Jalan ${formatPercentId(preset.percentages.uangJalan)}, Istri ${formatPercentId(preset.percentages.istri)}, dan Zakat ${formatPercentId(preset.percentages.zakat)}.")
            },
            confirmButton = {
                Button(onClick = {
                    onSaveConfig(AturKasConfig(preset.percentages, config.zakatMode))
                    isEditing = false
                    pendingPreset = null
                }) {
                    Text("Ya, Terapkan")
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingPreset = null }) {
                    Text("Batal")
                }
            }
        )
    }
}

@Composable
private fun CadanganScreen(
    transactionCount: Int,
    darkTheme: Boolean,
    onToggleDarkTheme: (Boolean) -> Unit,
    onExportJson: () -> Unit,
    onImportJson: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        OutlinedCard(modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Mode Gelap (Dark Mode)", fontWeight = FontWeight.Bold)
                    Text(
                        "Sesuaikan tampilan terang atau gelap.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                Switch(checked = darkTheme, onCheckedChange = onToggleDarkTheme)
            }
        }

        OutlinedCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Cadangan Offline JSON", fontWeight = FontWeight.Bold)
                Text(
                    "Simpan atau pulihkan file aturkas-backup.json ($transactionCount transaksi tersimpan lokal di perangkat).",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Button(onClick = onExportJson, modifier = Modifier.fillMaxWidth()) {
                    Icon(Icons.Filled.Download, null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Unduh Cadangan JSON")
                }
                OutlinedButton(onClick = onImportJson, modifier = Modifier.fillMaxWidth()) {
                    Icon(Icons.Filled.Upload, null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Impor & Pulihkan JSON")
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TxEditorDialog(
    initial: KasTransaction?,
    defaultType: TransactionType,
    defaultCategory: String,
    defaultTitle: String,
    onDismiss: () -> Unit,
    onSave: (KasTransaction) -> Unit
) {
    val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
    var type by remember { mutableStateOf(initial?.type ?: defaultType) }
    var category by remember { mutableStateOf(initial?.category ?: defaultCategory) }
    var date by remember { mutableStateOf(initial?.date ?: today) }
    var title by remember { mutableStateOf(initial?.title ?: defaultTitle) }
    var amountStr by remember { mutableStateOf(initial?.amount?.toString() ?: "") }
    var notes by remember { mutableStateOf(initial?.notes ?: "") }
    var err by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (initial == null) "Catat Transaksi Kas" else "Edit Transaksi") },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                err?.let {
                    Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = type == TransactionType.PEMASUKAN,
                        onClick = {
                            type = TransactionType.PEMASUKAN
                            category = "pemasukan_umum"
                        },
                        label = { Text("Pemasukan") }
                    )
                    FilterChip(
                        selected = type == TransactionType.PENGELUARAN,
                        onClick = {
                            type = TransactionType.PENGELUARAN
                            if (category == "pemasukan_umum") category = AllocationKey.BELANJA.storageKey
                        },
                        label = { Text("Pengeluaran") }
                    )
                }

                if (type == TransactionType.PENGELUARAN) {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        AllocationKey.entries.forEach { key ->
                            FilterChip(
                                selected = category == key.storageKey,
                                onClick = { category = key.storageKey },
                                label = { Text(key.label) }
                            )
                        }
                    }
                }

                OutlinedTextField(
                    value = date,
                    onValueChange = { date = it },
                    label = { Text("Tanggal (YYYY-MM-DD)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Keterangan") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = amountStr,
                    onValueChange = { amountStr = it.filter { ch -> ch.isDigit() } },
                    label = { Text("Nominal (Rp)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = notes,
                    onValueChange = { notes = it },
                    label = { Text("Catatan (Opsional)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(onClick = {
                val nominal = amountStr.toLongOrNull() ?: 0L
                if (title.isBlank()) {
                    err = "Keterangan wajib diisi."
                    return@Button
                }
                if (nominal <= 0L) {
                    err = "Nominal harus lebih dari 0."
                    return@Button
                }
                val nowIso = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).format(Date())
                onSave(
                    KasTransaction(
                        id = initial?.id ?: UUID.randomUUID().toString(),
                        date = date.ifBlank { today },
                        type = type,
                        category = if (type == TransactionType.PEMASUKAN) "pemasukan_umum" else category,
                        title = title.trim(),
                        amount = nominal,
                        notes = notes.trim(),
                        createdAt = initial?.createdAt ?: nowIso,
                        updatedAt = nowIso
                    )
                )
            }) {
                Text("Simpan")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Batal")
            }
        }
    )
}

package com.focusbomber.android

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.focusbomber.android.data.AppRule
import com.focusbomber.android.data.LaunchableApp
import com.focusbomber.android.data.RuleStore
import com.focusbomber.android.monitor.AppMonitorService
import com.focusbomber.android.usage.InstalledApps
import com.focusbomber.android.usage.UsageAccess
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { FocusBomberApp() }
    }

    @Composable
    private fun FocusBomberApp() {
        val store = remember { RuleStore(this) }
        val rules = remember { mutableStateListOf<AppRule>().apply { addAll(store.load()) } }
        var apps by remember { mutableStateOf<List<LaunchableApp>>(emptyList()) }
        var showPicker by remember { mutableStateOf(false) }
        var editing by remember { mutableStateOf<AppRule?>(null) }
        var usageGranted by remember { mutableStateOf(UsageAccess.isGranted(this)) }
        var overlayGranted by remember { mutableStateOf(Settings.canDrawOverlays(this)) }
        var monitoring by remember { mutableStateOf(AppMonitorService.isRunning) }

        val notificationPermission = rememberLauncherForActivityResult(
            ActivityResultContracts.RequestPermission(),
        ) { }

        LaunchedEffect(showPicker) {
            if (showPicker && apps.isEmpty()) {
                apps = withContext(Dispatchers.IO) { InstalledApps.load(this@MainActivity) }
            }
        }

        LaunchedEffect(Unit) {
            while (true) {
                usageGranted = UsageAccess.isGranted(this@MainActivity)
                overlayGranted = Settings.canDrawOverlays(this@MainActivity)
                monitoring = AppMonitorService.isRunning
                kotlinx.coroutines.delay(1_000L)
            }
        }

        MaterialTheme(
            colorScheme = MaterialTheme.colorScheme.copy(
                primary = Amber,
                secondary = Orange,
                background = Ink,
                surface = Panel,
                onPrimary = Color.Black,
                onBackground = Color.White,
                onSurface = Color.White,
            ),
        ) {
            Scaffold(
                containerColor = Ink,
                topBar = { FocusBomberTopBar() },
                floatingActionButton = {
                    FloatingActionButton(onClick = { showPicker = true }, containerColor = Amber) {
                        Icon(Icons.Default.Add, contentDescription = "제한 앱 추가", tint = Color.Black)
                    }
                },
            ) { padding ->
                LazyColumn(
                    modifier = Modifier.fillMaxSize().padding(padding).padding(horizontal = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item {
                        PermissionCard(
                            usageGranted = usageGranted,
                            overlayGranted = overlayGranted,
                            onUsage = { startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)) },
                            onOverlay = {
                                startActivity(
                                    Intent(
                                        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                                        Uri.parse("package:$packageName"),
                                    ),
                                )
                            },
                        )
                    }
                    item {
                        MonitorCard(
                            enabled = usageGranted && overlayGranted && rules.any { it.enabled },
                            monitoring = monitoring,
                            onToggle = {
                                if (monitoring) {
                                    stopService(Intent(this@MainActivity, AppMonitorService::class.java))
                                } else {
                                    if (Build.VERSION.SDK_INT >= 33) {
                                        notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
                                    }
                                    ContextCompat.startForegroundService(
                                        this@MainActivity,
                                        Intent(this@MainActivity, AppMonitorService::class.java),
                                    )
                                }
                            },
                        )
                    }
                    item {
                        Text("제한할 앱", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 20.sp)
                    }
                    if (rules.isEmpty()) {
                        item { EmptyRules(onAdd = { showPicker = true }) }
                    } else {
                        items(rules, key = { it.packageName }) { rule ->
                            RuleCard(
                                rule = rule,
                                usedMillis = if (usageGranted) UsageAccess.usedTodayMillis(this@MainActivity, rule.packageName) else 0L,
                                onEdit = { editing = rule },
                                onToggle = {
                                    val index = rules.indexOf(rule)
                                    rules[index] = rule.copy(enabled = !rule.enabled)
                                    store.save(rules)
                                },
                                onDelete = {
                                    rules.remove(rule)
                                    store.save(rules)
                                },
                            )
                        }
                    }
                    item { Spacer(Modifier.height(80.dp)) }
                }
            }
        }

        if (showPicker) {
            AppPickerDialog(
                apps = apps.filterNot { candidate -> rules.any { it.packageName == candidate.packageName } },
                onDismiss = { showPicker = false },
                onSelected = { selected ->
                    editing = AppRule(selected.packageName, selected.label, 30)
                    showPicker = false
                },
            )
        }

        editing?.let { draft ->
            RuleEditorDialog(
                rule = draft,
                onDismiss = { editing = null },
                onSave = { updated ->
                    val index = rules.indexOfFirst { it.packageName == updated.packageName }
                    if (index >= 0) rules[index] = updated else rules.add(updated)
                    store.save(rules)
                    editing = null
                },
            )
        }
    }
}

private val Ink = Color(0xFF0E1015)
private val Panel = Color(0xFF191C23)
private val Amber = Color(0xFFFFB300)
private val Orange = Color(0xFFFF5630)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FocusBomberTopBar() {
    TopAppBar(
        colors = TopAppBarDefaults.topAppBarColors(containerColor = Ink),
        title = {
            Column {
                Text("FOCUS BOMBER", color = Amber, fontWeight = FontWeight.Black, letterSpacing = 1.sp)
                Text("시간을 넘기면 앱이 폭격됩니다", color = Color.LightGray, fontSize = 12.sp)
            }
        },
    )
}

@Composable
private fun PermissionCard(
    usageGranted: Boolean,
    overlayGranted: Boolean,
    onUsage: () -> Unit,
    onOverlay: () -> Unit,
) {
    Card(colors = CardDefaults.cardColors(containerColor = Panel)) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("필수 권한", fontWeight = FontWeight.Bold, color = Color.White)
            PermissionRow("앱 사용시간 접근", usageGranted, onUsage)
            PermissionRow("다른 앱 위에 표시", overlayGranted, onOverlay)
            Text("사용 기록과 제한 설정은 이 기기에만 저장됩니다.", color = Color.Gray, fontSize = 12.sp)
        }
    }
}

@Composable
private fun PermissionRow(label: String, granted: Boolean, onClick: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
        Checkbox(checked = granted, onCheckedChange = { onClick() })
        Text(label, color = Color.White, modifier = Modifier.weight(1f))
        OutlinedButton(onClick = onClick) { Text(if (granted) "설정" else "허용") }
    }
}

@Composable
private fun MonitorCard(enabled: Boolean, monitoring: Boolean, onToggle: () -> Unit) {
    Card(colors = CardDefaults.cardColors(containerColor = if (monitoring) Color(0xFF24321F) else Panel)) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Icon(if (monitoring) Icons.Default.Stop else Icons.Default.PlayArrow, null, tint = Amber)
            Column(Modifier.weight(1f)) {
                Text(if (monitoring) "집중 감시 중" else "감시가 꺼져 있습니다", color = Color.White, fontWeight = FontWeight.Bold)
                Text("사용자가 직접 시작하고 언제든 중지할 수 있습니다.", color = Color.Gray, fontSize = 12.sp)
            }
            Button(onClick = onToggle, enabled = monitoring || enabled) {
                Text(if (monitoring) "중지" else "시작")
            }
        }
    }
}

@Composable
private fun EmptyRules(onAdd: () -> Unit) {
    Box(
        modifier = Modifier.fillMaxWidth().background(Panel, RoundedCornerShape(16.dp)).clickable(onClick = onAdd).padding(28.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text("+ 제한할 앱을 선택하세요", color = Color.LightGray)
    }
}

@Composable
private fun RuleCard(
    rule: AppRule,
    usedMillis: Long,
    onEdit: () -> Unit,
    onToggle: () -> Unit,
    onDelete: () -> Unit,
) {
    Card(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onEdit),
        colors = CardDefaults.cardColors(containerColor = Panel),
    ) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(rule.label, color = Color.White, fontWeight = FontWeight.Bold)
                val usage = usedMillis / 60_000L
                Text(
                    if (rule.limitMinutes == 0) "영구 차단" else "오늘 ${usage}분 / ${rule.limitMinutes}분",
                    color = if (rule.limitMinutes == 0) Orange else Color.LightGray,
                    fontSize = 13.sp,
                )
            }
            Switch(checked = rule.enabled, onCheckedChange = { onToggle() })
            IconButton(onClick = onDelete) { Icon(Icons.Default.Delete, "삭제", tint = Color.Gray) }
        }
    }
}

@Composable
private fun AppPickerDialog(apps: List<LaunchableApp>, onDismiss: () -> Unit, onSelected: (LaunchableApp) -> Unit) {
    var query by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {},
        dismissButton = { OutlinedButton(onClick = onDismiss) { Text("닫기") } },
        title = { Text("제한할 앱 선택") },
        text = {
            Column {
                OutlinedTextField(query, { query = it }, label = { Text("앱 검색") }, modifier = Modifier.fillMaxWidth())
                Spacer(Modifier.height(8.dp))
                LazyColumn(Modifier.height(420.dp)) {
                    items(apps.filter { it.label.contains(query, true) }) { app ->
                        Text(
                            app.label,
                            modifier = Modifier.fillMaxWidth().clickable { onSelected(app) }.padding(vertical = 14.dp),
                        )
                    }
                }
            }
        },
    )
}

@Composable
private fun RuleEditorDialog(rule: AppRule, onDismiss: () -> Unit, onSave: (AppRule) -> Unit) {
    var minutes by remember(rule) { mutableStateOf(rule.limitMinutes.toString()) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(rule.label) },
        text = {
            Column {
                Text("하루 제한시간", fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = minutes,
                    onValueChange = { value -> if (value.all(Char::isDigit) && value.length <= 4) minutes = value },
                    suffix = { Text("분") },
                    supportingText = { Text("0분은 영구 차단입니다.") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { onSave(rule.copy(limitMinutes = minutes.toIntOrNull()?.coerceIn(0, 1440) ?: 30)) },
                colors = ButtonDefaults.buttonColors(containerColor = Amber, contentColor = Color.Black),
            ) { Text("저장") }
        },
        dismissButton = { OutlinedButton(onClick = onDismiss) { Text("취소") } },
    )
}

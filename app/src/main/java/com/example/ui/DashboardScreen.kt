package com.example.ui

import android.widget.Space
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.data.WarmupConfig
import com.example.data.WarmupLog
import kotlinx.coroutines.launch

// Professional Polish M3 Material Colors (Light Palette)
private val DarkBg = Color(0xFFFEF7FF)        // Body Background
private val SurfaceCard = Color(0xFFF3EDF7)    // Card Surface Background
private val AccentCrimson = Color(0xFF6750A4)  // Primary Deep Purple
private val PulseRed = Color(0xFFB3261E)       // Alert / Error Crimson Red
private val NeonPink = Color(0xFF7D5260)       // Secondary Medium Crimson Violet
private val NeonTeal = Color(0xFF148563)       // Success Rich Emerald Green
private val TextPrimary = Color(0xFF1D1B20)    // High Contrast Primary Text
private val TextSecondary = Color(0xFF49454F)  // Legend Subtle Gray Label Text
private val M3PillBg = Color(0xFFEADDFF)       // Custom Active Badge Purple
private val M3PillText = Color(0xFF21005D)     // Custom Active Badge Text
private val AccentBorder = Color(0xFFCAC4D0)   // Primary M3 Neutral Border
private val WhiteCard = Color(0xFFFFFFFF)      // Pure White Nested Accent Surface

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DashboardScreen(
    viewModel: WarmupViewModel,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val config by viewModel.config.collectAsStateWithLifecycle()
    val logs by viewModel.logs.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    
    // Check accessibility status periodically
    var isAccessibilityEnabled by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        while (true) {
            isAccessibilityEnabled = viewModel.isAccessibilityServiceEnabled(context)
            kotlinx.coroutines.delay(2000)
        }
    }

    Scaffold(
        modifier = modifier.fillMaxSize(),
        topBar = {
            CenterAlignedTopAppBar(
                title = {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center
                    ) {
                        Text(
                            text = "TIKTOK WARMUP",
                            fontWeight = FontWeight.ExtraBold,
                            fontFamily = FontFamily.Monospace,
                            letterSpacing = 2.sp,
                            color = AccentCrimson,
                            fontSize = 20.sp
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        ServiceStatusPulseIndicator(config.isRunning && isAccessibilityEnabled)
                    }
                },
                colors = TopAppBarDefaults.centerAlignedTopAppBarColors(
                    containerColor = DarkBg,
                    titleContentColor = AccentCrimson
                )
            )
        },
        containerColor = DarkBg
    ) { innerPadding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .background(DarkBg)
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // Section 1: Accessibility Warning Header
            if (!isAccessibilityEnabled) {
                item {
                    AccessibilityAlertCard(
                        onOpenSettings = { viewModel.openAccessibilitySettings(context) }
                    )
                }
            }

            // Section 2: Master Switch & Launch Actions
            item {
                ControlPanelCard(
                    config = config,
                    isServiceEnabled = isAccessibilityEnabled,
                    onToggleService = { viewModel.toggleAutomation() },
                    onDirectSearch = { viewModel.triggerKeywordSearch(context) }
                )
            }

            // Section 3: Sliders and interaction dynamics
            item {
                InteractionRatesCard(
                    config = config,
                    onUpdateRates = { like, comment, share ->
                        viewModel.updateRates(like, comment, share)
                    },
                    onUpdateWatchSeconds = { min, max ->
                        viewModel.updateWatchDuration(min, max)
                    }
                )
            }

            // Section 4: Target Keywords & Niche
            item {
                KeywordsCard(
                    config = config,
                    onKeywordsUpdated = { viewModel.updateKeywordsString(it) }
                )
            }

            // Section 5: Comment Templates
            item {
                CommentsConfigCard(
                    config = config,
                    onCommentsUpdated = { viewModel.updateCommentsString(it) }
                )
            }

            // Section 6: Execution Terminal Ticker
            item {
                ActivityLogsCard(
                    logs = logs,
                    onClearLogs = { viewModel.clearLogHistory() }
                )
            }

            // Final Spacing Padding
            item {
                Spacer(modifier = Modifier.height(32.dp))
            }
        }
    }
}

@Composable
fun ServiceStatusPulseIndicator(isActive: Boolean) {
    val infiniteTransition = rememberInfiniteTransition(label = "pulse")
    val scale by infiniteTransition.animateFloat(
        initialValue = 0.8f,
        targetValue = 1.4f,
        animationSpec = infiniteRepeatable(
            animation = tween(1000, easing = LinearEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "scale"
    )

    val color = if (isActive) NeonTeal else TextSecondary
    
    Box(
        modifier = Modifier
            .size(12.dp)
            .drawBehind {
                if (isActive) {
                    drawCircle(
                        color = color.copy(alpha = 0.4f),
                        radius = (size.minDimension / 2) * scale,
                        style = Stroke(width = 2.dp.toPx())
                    )
                }
                drawCircle(color = color, radius = size.minDimension / 2.5f)
            }
    )
}

@Composable
fun AccessibilityAlertCard(onOpenSettings: () -> Unit) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .border(1.dp, PulseRed.copy(alpha = 0.5f), RoundedCornerShape(16.dp))
            .testTag("accessibility_alert"),
        colors = CardDefaults.cardColors(containerColor = SurfaceCard)
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Icon(
                imageVector = Icons.Default.Warning,
                contentDescription = "Warning icon",
                tint = PulseRed,
                modifier = Modifier.size(36.dp)
            )
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = "Accessibility Service Required",
                color = TextPrimary,
                fontWeight = FontWeight.Bold,
                fontSize = 16.sp,
                fontFamily = FontFamily.Monospace
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "To allow this app to scroll, double tap to like, and place warm-up comments on TikTok automatically, you must enable its Accessibility Service in your Android settings.",
                color = TextSecondary,
                fontSize = 13.sp,
                textAlign = TextAlign.Center,
                lineHeight = 18.sp
            )
            Spacer(modifier = Modifier.height(16.dp))
            Button(
                onClick = onOpenSettings,
                colors = ButtonDefaults.buttonColors(containerColor = AccentCrimson),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
                    .testTag("enable_accessibility_button"),
                shape = RoundedCornerShape(12.dp)
            ) {
                Text(
                    text = "Grant & Enable Service",
                    fontWeight = FontWeight.Bold,
                    color = Color.White
                )
            }
        }
    }
}

@Composable
fun ControlPanelCard(
    config: WarmupConfig,
    isServiceEnabled: Boolean,
    onToggleService: () -> Unit,
    onDirectSearch: () -> Unit
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("control_panel_card"),
        colors = CardDefaults.cardColors(containerColor = SurfaceCard)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(
                text = "AUTOMATION RUNNER",
                color = AccentCrimson,
                fontWeight = FontWeight.SemiBold,
                fontSize = 12.sp,
                fontFamily = FontFamily.Monospace,
                letterSpacing = 1.sp
            )
            Spacer(modifier = Modifier.height(16.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column {
                    Text(
                        text = if (config.isRunning) "Warm-Up Status: RUNNING" else "Warm-Up Status: PAUSED",
                        color = if (config.isRunning) NeonTeal else TextSecondary,
                        fontWeight = FontWeight.Bold,
                        fontSize = 16.sp
                    )
                    Text(
                        text = if (config.isRunning && !isServiceEnabled) "Awaiting service authorization" else "Loop sweeps automatically",
                        color = TextSecondary,
                        fontSize = 12.sp
                    )
                }

                Switch(
                    checked = config.isRunning,
                    onCheckedChange = { onToggleService() },
                    colors = SwitchDefaults.colors(
                        checkedThumbColor = Color.White,
                        checkedTrackColor = NeonTeal,
                        uncheckedThumbColor = TextSecondary,
                        uncheckedTrackColor = AccentBorder
                    ),
                    modifier = Modifier.testTag("master_warmup_switch")
                )
            }

            Spacer(modifier = Modifier.height(16.dp))
            HorizontalDivider(color = AccentBorder.copy(alpha = 0.5f))
            Spacer(modifier = Modifier.height(16.dp))

            // Quick Hotkeys
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Button(
                    onClick = onDirectSearch,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = WhiteCard,
                        contentColor = AccentCrimson
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                        .border(1.dp, AccentBorder, RoundedCornerShape(12.dp))
                        .testTag("quick_search_button"),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Icon(
                        imageVector = Icons.Default.Search,
                        contentDescription = "Search keyword",
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(text = "Search Niche", fontSize = 13.sp, fontWeight = FontWeight.Bold)
                }

                Button(
                    onClick = onToggleService,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (config.isRunning) PulseRed else AccentCrimson,
                        contentColor = Color.White
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                        .testTag("toggle_cycle_button"),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Icon(
                        imageVector = if (config.isRunning) Icons.Default.Close else Icons.Default.PlayArrow,
                        contentDescription = "Play/pause",
                        tint = Color.White,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = if (config.isRunning) "Halt Warm-up" else "Trigger Warm-up",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color.White
                    )
                }
            }
        }
    }
}

@Composable
fun InteractionRatesCard(
    config: WarmupConfig,
    onUpdateRates: (Int, Int, Int) -> Unit,
    onUpdateWatchSeconds: (Int, Int) -> Unit
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("interaction_rates_card"),
        colors = CardDefaults.cardColors(containerColor = SurfaceCard)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(
                text = "INTERACTION DYNAMICS (%)",
                color = AccentCrimson,
                fontWeight = FontWeight.SemiBold,
                fontSize = 12.sp,
                fontFamily = FontFamily.Monospace,
                letterSpacing = 1.sp
            )
            Spacer(modifier = Modifier.height(16.dp))

            // Like Rate
            Text(
                text = "Auto-Like Probability: ${config.likeRate}%",
                color = TextPrimary,
                fontSize = 14.sp
            )
            Slider(
                value = config.likeRate.toFloat(),
                onValueChange = { onUpdateRates(it.toInt(), config.commentRate, config.shareRate) },
                valueRange = 0f..100f,
                colors = SliderDefaults.colors(
                    thumbColor = AccentCrimson,
                    activeTrackColor = AccentCrimson,
                    inactiveTrackColor = M3PillBg
                ),
                modifier = Modifier.testTag("like_slider")
            )

            // Comment Rate
            Text(
                text = "Auto-Comment Probability: ${config.commentRate}%",
                color = TextPrimary,
                fontSize = 14.sp
            )
            Slider(
                value = config.commentRate.toFloat(),
                onValueChange = { onUpdateRates(config.likeRate, it.toInt(), config.shareRate) },
                valueRange = 0f..100f,
                colors = SliderDefaults.colors(
                    thumbColor = NeonPink,
                    activeTrackColor = NeonPink,
                    inactiveTrackColor = M3PillBg
                ),
                modifier = Modifier.testTag("comment_slider")
            )

            // Share Rate
            Text(
                text = "Auto-Share/Copy-Link Probability: ${config.shareRate}%",
                color = TextPrimary,
                fontSize = 14.sp
            )
            Slider(
                value = config.shareRate.toFloat(),
                onValueChange = { onUpdateRates(config.likeRate, config.commentRate, it.toInt()) },
                valueRange = 0f..100f,
                colors = SliderDefaults.colors(
                    thumbColor = NeonTeal,
                    activeTrackColor = NeonTeal,
                    inactiveTrackColor = M3PillBg
                ),
                modifier = Modifier.testTag("share_slider")
            )

            Spacer(modifier = Modifier.height(12.dp))
            HorizontalDivider(color = AccentBorder.copy(alpha = 0.5f))
            Spacer(modifier = Modifier.height(12.dp))

            // Watch Durations
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Video Watch Range:",
                    color = TextPrimary,
                    fontSize = 14.sp
                )
                Text(
                    text = "${config.minWatchSeconds}s - ${config.maxWatchSeconds}s",
                    color = AccentCrimson,
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp,
                    fontFamily = FontFamily.Monospace
                )
            }
            Spacer(modifier = Modifier.height(8.dp))
            
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(text = "Min (sec)", color = TextSecondary, fontSize = 11.sp)
                    Slider(
                        value = config.minWatchSeconds.toFloat(),
                        onValueChange = { onUpdateWatchSeconds(it.toInt().coerceAtMost(config.maxWatchSeconds), config.maxWatchSeconds) },
                        valueRange = 3f..30f,
                        colors = SliderDefaults.colors(
                            thumbColor = AccentCrimson,
                            activeTrackColor = AccentCrimson,
                            inactiveTrackColor = M3PillBg
                        )
                    )
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(text = "Max (sec)", color = TextSecondary, fontSize = 11.sp)
                    Slider(
                        value = config.maxWatchSeconds.toFloat(),
                        onValueChange = { onUpdateWatchSeconds(config.minWatchSeconds, it.toInt().coerceAtLeast(config.minWatchSeconds)) },
                        valueRange = 10f..60f,
                        colors = SliderDefaults.colors(
                            thumbColor = AccentCrimson,
                            activeTrackColor = AccentCrimson,
                            inactiveTrackColor = M3PillBg
                        )
                    )
                }
            }
        }
    }
}

@Composable
fun KeywordsCard(
    config: WarmupConfig,
    onKeywordsUpdated: (String) -> Unit
) {
    var rawText by remember(config.keywordsString) { mutableStateOf(config.keywordsString) }
    val keyboardController = LocalSoftwareKeyboardController.current

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("keywords_card"),
        colors = CardDefaults.cardColors(containerColor = SurfaceCard)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(
                text = "NICHE SEARCH KEYWORDS",
                color = AccentCrimson,
                fontWeight = FontWeight.SemiBold,
                fontSize = 12.sp,
                fontFamily = FontFamily.Monospace,
                letterSpacing = 1.sp
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "Separate with commas. These are searched randomly to warm up the True Crime feed context.",
                color = TextSecondary,
                fontSize = 11.sp
            )
            Spacer(modifier = Modifier.height(14.dp))

            OutlinedTextField(
                value = rawText,
                onValueChange = { 
                    rawText = it
                    onKeywordsUpdated(it)
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("keywords_input_field"),
                textStyle = LocalTextStyle.current.copy(color = TextPrimary, fontSize = 14.sp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = AccentCrimson,
                    unfocusedBorderColor = AccentBorder,
                    focusedContainerColor = WhiteCard,
                    unfocusedContainerColor = WhiteCard
                ),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { keyboardController?.hide() })
            )

            Spacer(modifier = Modifier.height(12.dp))

            // Render current tags
            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                spacing = 6.dp
            ) {
                config.getKeywords().forEach { keyword ->
                    Box(
                        modifier = Modifier
                            .background(M3PillBg, RoundedCornerShape(8.dp))
                            .border(1.dp, AccentCrimson.copy(alpha = 0.3f), RoundedCornerShape(8.dp))
                            .padding(horizontal = 8.dp, vertical = 4.dp)
                    ) {
                        Text(
                            text = keyword,
                            color = M3PillText,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun CommentsConfigCard(
    config: WarmupConfig,
    onCommentsUpdated: (String) -> Unit
) {
    var rawText by remember(config.commentsString) { mutableStateOf(config.commentsString) }
    val keyboardController = LocalSoftwareKeyboardController.current

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("comments_card"),
        colors = CardDefaults.cardColors(containerColor = SurfaceCard)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(
                text = "COMMENTING TEMPLATES",
                color = AccentCrimson,
                fontWeight = FontWeight.SemiBold,
                fontSize = 12.sp,
                fontFamily = FontFamily.Monospace,
                letterSpacing = 1.sp
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "Add one comment template per line. These are placed randomly during interactive comments.",
                color = TextSecondary,
                fontSize = 11.sp
            )
            Spacer(modifier = Modifier.height(14.dp))

            OutlinedTextField(
                value = rawText,
                onValueChange = { 
                    rawText = it
                    onCommentsUpdated(it)
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 100.dp)
                    .testTag("comments_input_field"),
                textStyle = LocalTextStyle.current.copy(color = TextPrimary, fontSize = 13.sp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = AccentCrimson,
                    unfocusedBorderColor = AccentBorder,
                    focusedContainerColor = WhiteCard,
                    unfocusedContainerColor = WhiteCard
                ),
                maxLines = 10,
                minLines = 4
            )
            
            Spacer(modifier = Modifier.height(10.dp))
            
            Text(
                text = "Currently Loaded Templates: ${config.getComments().size}",
                color = AccentCrimson,
                fontWeight = FontWeight.Bold,
                fontSize = 12.sp,
                fontFamily = FontFamily.Monospace
            )
        }
    }
}

@Composable
fun ActivityLogsCard(
    logs: List<WarmupLog>,
    onClearLogs: () -> Unit
) {
    val listState = rememberLazyListState()
    
    // Auto scroll down or stay at top on logs list change
    LaunchedEffect(logs.size) {
        if (logs.isNotEmpty()) {
            listState.animateScrollToItem(0)
        }
    }

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("logs_card"),
        colors = CardDefaults.cardColors(containerColor = SurfaceCard)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "WARMUP LIVE TICKER",
                    color = AccentCrimson,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 12.sp,
                    fontFamily = FontFamily.Monospace,
                    letterSpacing = 1.sp
                )
                
                IconButton(
                    onClick = onClearLogs,
                    modifier = Modifier
                        .size(32.dp)
                        .testTag("clear_logs_button")
                ) {
                    Icon(
                        imageVector = Icons.Default.Delete,
                        contentDescription = "Clear Logs",
                        tint = TextSecondary,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
            Spacer(modifier = Modifier.height(10.dp))

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(200.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(WhiteCard)
                    .border(1.dp, AccentBorder, RoundedCornerShape(8.dp))
                    .padding(8.dp)
            ) {
                if (logs.isEmpty()) {
                    Column(
                        modifier = Modifier.fillMaxSize(),
                        verticalArrangement = Arrangement.Center,
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Icon(
                            imageVector = Icons.Default.Info,
                            contentDescription = "No Activities logo",
                            tint = TextSecondary,
                            modifier = Modifier.size(36.dp)
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = "Idle. No warmup actions captured.\nToggle Warm-Up to begin.",
                            color = TextSecondary,
                            fontSize = 12.sp,
                            textAlign = TextAlign.Center,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                } else {
                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize(),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        items(logs, key = { it.id }) { log ->
                            LogItemRow(log = log)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun LogItemRow(log: WarmupLog) {
    val (color, icon) = when (log.actionType) {
        "SEARCH" -> Pair(NeonTeal, Icons.Default.Search)
        "SCROLL" -> Pair(TextSecondary, Icons.Default.Refresh)
        "LIKE" -> Pair(AccentCrimson, Icons.Default.Favorite)
        "COMMENT" -> Pair(NeonPink, Icons.AutoMirrored.Filled.Send)
        "ERROR" -> Pair(PulseRed, Icons.Default.Warning)
        else -> Pair(TextSecondary, Icons.Default.Info)
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("log_row_${log.id}"),
        verticalAlignment = Alignment.Top
    ) {
        Text(
            text = "[${log.getFormattedTime()}]",
            color = TextSecondary,
            fontSize = 11.sp,
            fontFamily = FontFamily.Monospace,
            modifier = Modifier.width(72.dp)
        )
        
        Icon(
            imageVector = icon,
            contentDescription = "Action type prefix",
            tint = color,
            modifier = Modifier
                .padding(top = 2.dp)
                .size(12.dp)
        )
        
        Spacer(modifier = Modifier.width(6.dp))

        Text(
            text = log.message,
            color = if (log.actionType == "ERROR") PulseRed else TextPrimary,
            fontSize = 11.sp,
            fontFamily = FontFamily.Monospace,
            modifier = Modifier.weight(1f)
        )
    }
}

// FlowRow Layout helper for displaying keywords cleanly dynamically
@Composable
fun FlowRow(
    modifier: Modifier = Modifier,
    spacing: androidx.compose.ui.unit.Dp = 4.dp,
    content: @Composable () -> Unit
) {
    androidx.compose.ui.layout.Layout(
        content = content,
        modifier = modifier
    ) { measurables, constraints ->
        val spacingPx = spacing.roundToPx()
        val placeables = measurables.map { it.measure(constraints) }
        
        val rows = mutableListOf<List<androidx.compose.ui.layout.Placeable>>()
        var currentRow = mutableListOf<androidx.compose.ui.layout.Placeable>()
        var currentRowWidth = 0
        
        placeables.forEach { placeable ->
            if (currentRowWidth + placeable.width + spacingPx > constraints.maxWidth && currentRow.isNotEmpty()) {
                rows.add(currentRow)
                currentRow = mutableListOf()
                currentRowWidth = 0
            }
            currentRow.add(placeable)
            currentRowWidth += placeable.width + spacingPx
        }
        if (currentRow.isNotEmpty()) {
            rows.add(currentRow)
        }
        
        val height = rows.sumOf { row -> row.maxOf { it.height } } + (rows.size - 1).coerceAtLeast(0) * spacingPx
        
        layout(constraints.maxWidth, height) {
            var y = 0
            rows.forEach { row ->
                var x = 0
                val rowHeight = row.maxOf { it.height }
                row.forEach { placeable ->
                    placeable.placeRelative(x, y)
                    x += placeable.width + spacingPx
                }
                y += rowHeight + spacingPx
            }
        }
    }
}

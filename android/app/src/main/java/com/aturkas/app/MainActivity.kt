package com.aturkas.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.aturkas.app.data.AturKasStore
import com.aturkas.app.ui.AturKasApp
import com.aturkas.app.ui.theme.AturKasTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val store = AturKasStore(applicationContext)

        setContent {
            var darkTheme by remember { mutableStateOf(store.loadDarkTheme()) }

            AturKasTheme(darkTheme = darkTheme) {
                AturKasApp(
                    store = store,
                    darkTheme = darkTheme,
                    onToggleDarkTheme = { next ->
                        darkTheme = next
                        store.saveDarkTheme(next)
                    }
                )
            }
        }
    }
}

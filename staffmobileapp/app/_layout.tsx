import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { Stack, usePathname, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { queryClient } from '@/lib/queryClient';
import { ToastHost } from '@/lib/toast';
import { AppGate } from '@/components/gates/AppGate';
import { colors } from '@/theme';
import { loadContentOverrides } from '@/i18n/content-store';
import { addBreadcrumb, initMonitor, reportError } from '@/lib/monitor';
import { resolveApiBaseUrl } from '@/stores/endpoint';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

// MONITOR-1: crashes, failed API calls and the user's last steps → Platform Admin → Monitoring.
initMonitor({
  source: 'staff-app',
  appVersion: Constants.expoConfig?.version,
  getApiBase: () => resolveApiBaseUrl(),
});

/** MONITOR-1: expo-router shows this (instead of a dead app) when a screen crashes. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    reportError(error, { type: 'render-crash', level: 'ERROR' });
  }, [error]);
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        padding: 24,
        backgroundColor: colors.bg,
      }}
    >
      <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>
        Ինչ-որ բան սխալ գնաց
      </Text>
      <Text style={{ color: colors.text, opacity: 0.7, textAlign: 'center' }}>
        Что-то пошло не так · Something went wrong. The problem was reported automatically.
      </Text>
      <Pressable
        onPress={() => void retry()}
        style={{
          marginTop: 8,
          paddingHorizontal: 20,
          paddingVertical: 10,
          borderRadius: 10,
          backgroundColor: colors.surface,
        }}
      >
        <Text style={{ color: colors.text, fontWeight: '600' }}>Try again</Text>
      </Pressable>
    </View>
  );
}

export default function RootLayout() {
  // MONITOR-1: screen changes as breadcrumbs for crash reports.
  const pathname = usePathname();
  useEffect(() => {
    addBreadcrumb('navigate', pathname);
  }, [pathname]);

  useEffect(() => {
    const id = setTimeout(() => SplashScreen.hideAsync().catch(() => undefined), 300);
    return () => clearTimeout(id);
  }, []);

  // CONTENT-2: texts edited in Platform Admin → Content (saved for offline use).
  useEffect(() => {
    void loadContentOverrides();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="light" />
          <AppGate>
            <Stack
              screenOptions={{
                headerStyle: { backgroundColor: colors.surface },
                headerTintColor: colors.text,
                headerTitleStyle: { fontWeight: '700' },
                contentStyle: { backgroundColor: colors.bg },
                headerBackButtonDisplayMode: 'minimal',
              }}
            >
              <Stack.Screen name="index" options={{ headerShown: false }} />
              <Stack.Screen name="(pos)" options={{ headerShown: false }} />
              <Stack.Screen name="kitchen" options={{ headerShown: false }} />
            </Stack>
          </AppGate>
          <ToastHost />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors } from '../components/ui';
import { AppProvider } from '../state/AppContext';

export const unstable_settings = { anchor: 'index' };

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.bg },
            headerShadowVisible: false,
            headerTintColor: colors.ink,
            headerTitleStyle: { fontWeight: '700' },
            contentStyle: { backgroundColor: colors.bg },
          }}
        >
          <Stack.Screen name="index" options={{ title: 'Dulce Cuenta' }} />
          <Stack.Screen name="onboarding" options={{ title: 'Bienvenida', headerBackVisible: false }} />
          <Stack.Screen name="ingredient/new" options={{ title: 'Nuevo ingrediente', presentation: 'modal' }} />
          <Stack.Screen name="ingredient/[id]" options={{ title: 'Ingrediente', presentation: 'modal' }} />
          <Stack.Screen name="recipe/new" options={{ title: 'Nueva receta', presentation: 'modal' }} />
          <Stack.Screen name="recipe/[id]/index" options={{ title: 'Receta' }} />
          <Stack.Screen name="recipe/[id]/edit" options={{ title: 'Editar receta', presentation: 'modal' }} />
          <Stack.Screen name="recipe/[id]/line" options={{ title: 'Ingrediente de la receta', presentation: 'modal' }} />
          <Stack.Screen name="order/new" options={{ title: 'Nuevo pedido', presentation: 'modal' }} />
          <Stack.Screen name="order/[id]/index" options={{ title: 'Pedido' }} />
          <Stack.Screen name="order/[id]/edit" options={{ title: 'Editar pedido', presentation: 'modal' }} />
          <Stack.Screen name="order/[id]/item" options={{ title: 'Producto del pedido', presentation: 'modal' }} />
          <Stack.Screen name="order/[id]/payment" options={{ title: 'Registrar pago', presentation: 'modal' }} />
          <Stack.Screen name="order/[id]/message" options={{ title: 'Enviar por WhatsApp', presentation: 'modal' }} />
          <Stack.Screen name="shopping" options={{ title: 'Lista de compras' }} />
          <Stack.Screen name="settings" options={{ title: 'Ajustes' }} />
          <Stack.Screen name="paywall" options={{ title: 'Dulce Cuenta Pro', presentation: 'modal' }} />
        </Stack>
      </AppProvider>
    </SafeAreaProvider>
  );
}

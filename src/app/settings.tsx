import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Linking, ScrollView, Text, View } from 'react-native';
import { Button, Card, Chip, colors, Field, s } from '../components/ui';
import { BackupError, exportBackup, MAX_BACKUP_BYTES, parseBackup, restoreBackup } from '../data/backup';
import { ordersCsv } from '../domain/exporters';
import { CURRENCIES, currencyDecimals, moneyInput, parseAmountOrZero } from '../domain/money';
import { FREE_RECIPE_LIMIT, hasFeature } from '../domain/plan';
import { restore } from '../services/billing';
import { pickTextFile, shareText } from '../services/files';
import { useApp } from '../state/AppContext';

export const PRIVACY_URL = 'https://rutas-la.github.io/politicas/dulce-cuenta/privacidad.html';

function pctOf(t: string, max: number): number | null {
  const v = Number(t.trim().replace(',', '.').replace('%', ''));
  return t.trim() !== '' && Number.isFinite(v) && v >= 0 && v <= max ? v : null;
}

export default function SettingsScreen() {
  const { settings, saveSettings, orders, items, ingredients, recipes, isPro, setPro, today, db, reload } = useApp();
  const cur = settings.currency;
  const [name, setName] = useState(settings.businessName);
  const [cc, setCc] = useState(settings.countryCode);
  const [currency, setCurrency] = useState(cur);
  const [hour, setHour] = useState(moneyInput(settings.hourlyRate, cur));
  const [oven, setOven] = useState(moneyInput(settings.ovenRate, cur));
  const [margin, setMargin] = useState(String(settings.defaultMargin));
  const [overhead, setOverhead] = useState(String(settings.defaultOverhead));
  const [roundTo, setRoundTo] = useState(moneyInput(settings.roundTo, cur));
  const [deposit, setDeposit] = useState(String(settings.depositPct));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [backupBusy, setBackupBusy] = useState<'export' | 'import' | null>(null);
  const hasMoney = ingredients.length > 0 || orders.length > 0 || recipes.some((r) => r.sale_price !== null);

  /** Keeps what the boxes say ("15") when the currency changes decimals: 15.00 USD → 15 COP. */
  const changeCurrency = (next: string) => {
    const conv = (box: string) => {
      const v = parseAmountOrZero(box, currency);
      if (v === null) return box;
      const units = v / 10 ** currencyDecimals(currency);
      return moneyInput(Math.round(units * 10 ** currencyDecimals(next)), next);
    };
    setHour(conv(hour));
    setOven(conv(oven));
    setRoundTo(conv(roundTo));
    setCurrency(next);
  };

  const save = async () => {
    const e: Record<string, string> = {};
    const h = parseAmountOrZero(hour, currency);
    const o = parseAmountOrZero(oven, currency);
    const r = parseAmountOrZero(roundTo, currency);
    const m = pctOf(margin, 1000);
    const oh = pctOf(overhead, 1000);
    const d = pctOf(deposit, 100);
    if (h === null) e.hour = 'Monto no válido';
    if (o === null) e.oven = 'Monto no válido';
    if (r === null) e.round = 'Monto no válido';
    if (m === null) e.margin = 'Entre 0 y 1000';
    if (oh === null) e.overhead = 'Entre 0 y 1000';
    if (d === null) e.deposit = 'Entre 0 y 100';
    if (currency !== cur && hasMoney && currencyDecimals(currency) !== currencyDecimals(cur))
      e.currency = 'No puedes cambiar a una moneda con distinta cantidad de decimales cuando ya cargaste precios.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const commit = async () => {
      await saveSettings({
        businessName: name, countryCode: cc, currency, hourlyRate: h!, ovenRate: o!, roundTo: r!, defaultMargin: m!, defaultOverhead: oh!, depositPct: d!,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    };
    if (currency !== cur && hasMoney) {
      return Alert.alert('Cambiar moneda', `Los montos no se convierten: ${cur} 100 pasará a mostrarse como ${currency} 100. ¿Continuar?`, [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Cambiar', onPress: commit },
      ]);
    }
    await commit();
  };

  const exportCsv = async () => {
    if (!hasFeature('csv_export', isPro)) return router.push({ pathname: '/paywall', params: { reason: 'csv' } });
    try {
      await shareText(`pedidos-${today}.csv`, ordersCsv(orders, items, settings.currency), 'text/csv');
    } catch (e) {
      Alert.alert('No se pudo exportar', e instanceof Error ? e.message : '');
    }
  };

  const doBackup = async () => {
    setBackupBusy('export');
    try {
      const backup = await exportBackup(db, settings);
      await shareText(`respaldo-dulce-cuenta-${today}.json`, JSON.stringify(backup), 'application/json');
      await saveSettings({ lastBackupAt: today });
    } catch (e) {
      Alert.alert('No se pudo crear el respaldo', e instanceof Error ? e.message : '');
    } finally {
      setBackupBusy(null);
    }
  };

  const doImport = async () => {
    setBackupBusy('import');
    try {
      const text = await pickTextFile(MAX_BACKUP_BYTES);
      if (text === null) return;
      const backup = parseBackup(text);
      const when = backup.exported_at && !Number.isNaN(Date.parse(backup.exported_at)) ? ` (guardado el ${new Date(backup.exported_at).toLocaleDateString('es')})` : '';
      Alert.alert(
        'Restaurar respaldo',
        `El respaldo tiene ${backup.ingredients.length} ingredientes, ${backup.recipes.length} recetas y ${backup.orders.length} pedidos${when}. Se reemplazará TODO lo que hay ahora en este teléfono. ¿Continuar?`,
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Reemplazar',
            style: 'destructive',
            onPress: async () => {
              try {
                await restoreBackup(db, backup);
                await reload();
                router.replace('/');
                Alert.alert('Listo', 'Tus datos se restauraron.');
              } catch (e) {
                Alert.alert('No se pudo restaurar', e instanceof Error ? e.message : '');
              }
            },
          },
        ],
      );
    } catch (e) {
      Alert.alert(e instanceof BackupError ? 'Archivo no válido' : 'No se pudo leer el archivo', e instanceof Error ? e.message : '');
    } finally {
      setBackupBusy(null);
    }
  };

  const doRestorePurchases = async () => {
    try {
      const ok = await restore();
      setPro(ok);
      Alert.alert(ok ? '¡Listo!' : 'Sin compras', ok ? 'Tu suscripción Pro está activa.' : 'No encontramos una suscripción activa en esta cuenta de Google.');
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : '');
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card style={{ marginBottom: 16, backgroundColor: isPro ? colors.okBg : colors.soft }}>
        <Text style={s.h2}>{isPro ? '⭐ Dulce Cuenta Pro activo' : 'Plan gratis'}</Text>
        <Text style={[s.muted, { marginTop: 4 }]}>
          {isPro ? 'Gracias por apoyar la app.' : `Hasta ${FREE_RECIPE_LIMIT} recetas. Pro: recetas ilimitadas, lista de compras, PDF, historial y Excel.`}
        </Text>
        {!isPro ? <Button testID="go-pro" title="Ver Pro" style={{ marginTop: 10 }} onPress={() => router.push('/paywall')} /> : null}
      </Card>

      <Text style={[s.h2, { marginBottom: 10 }]}>Tu emprendimiento</Text>
      <Field label="Nombre" value={name} onChangeText={setName} maxLength={60} />
      <Field label="Código de país para WhatsApp" value={cc} onChangeText={setCc} keyboardType="number-pad" maxLength={4} />
      <Text style={s.label}>Moneda</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 4 }}>
        {CURRENCIES.map((c) => (
          <Chip key={c.code} label={c.code} active={currency === c.code} onPress={() => changeCurrency(c.code)} />
        ))}
      </View>
      {errors.currency ? <Text style={[s.error, { marginBottom: 10 }]}>{errors.currency}</Text> : null}

      <Text style={[s.h2, { marginTop: 16, marginBottom: 10 }]}>Cómo calcular tus precios</Text>
      <Field testID="settings-hour" label="Tu valor hora de trabajo" value={hour} onChangeText={setHour} keyboardType="decimal-pad" error={errors.hour} hint="Lo que quieres ganar por cada hora que pasas en la cocina." />
      <Field testID="settings-oven" label="Gas o luz del horno, por hora" value={oven} onChangeText={setOven} keyboardType="decimal-pad" error={errors.oven} hint="Aproximado: tu factura dividida por las horas de horno del mes." />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Field testID="settings-margin" label="Ganancia (%)" value={margin} onChangeText={setMargin} keyboardType="decimal-pad" maxLength={6} error={errors.margin} />
        </View>
        <View style={{ flex: 1 }}>
          <Field testID="settings-overhead" label="Imprevistos (%)" value={overhead} onChangeText={setOverhead} keyboardType="decimal-pad" maxLength={6} error={errors.overhead} />
        </View>
      </View>
      <Text style={[s.muted, { marginTop: -6, marginBottom: 12, fontSize: 13 }]}>Se usan al crear recetas nuevas; cada receta puede tener los suyos.</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Field testID="settings-round" label="Redondear precios a" value={roundTo} onChangeText={setRoundTo} keyboardType="decimal-pad" error={errors.round} hint="Ej.: 100 → $1.230 pasa a $1.300" />
        </View>
        <View style={{ flex: 1 }}>
          <Field testID="settings-deposit" label="Seña (%)" value={deposit} onChangeText={setDeposit} keyboardType="decimal-pad" maxLength={5} error={errors.deposit} />
        </View>
      </View>
      <Button testID="save-settings" title={saved ? 'Guardado ✓' : 'Guardar'} onPress={save} />

      <Text style={[s.h2, { marginTop: 28, marginBottom: 10 }]}>Tus datos</Text>
      <Text style={[s.muted, { marginBottom: 10 }]}>
        Tus recetas y pedidos viven solo en este teléfono. Guarda un respaldo de vez en cuando (por ejemplo en Google Drive o enviándotelo por WhatsApp) para no perderlos si cambias o pierdes el teléfono.
      </Text>
      <Button testID="backup-export" title="Guardar respaldo" kind="secondary" loading={backupBusy === 'export'} onPress={doBackup} />
      <Button testID="backup-import" title="Restaurar desde un respaldo" kind="secondary" style={{ marginTop: 10 }} loading={backupBusy === 'import'} onPress={doImport} />
      <Button testID="export-csv" title={`Exportar pedidos a Excel (CSV)${isPro ? '' : ' ⭐'}`} kind="secondary" style={{ marginTop: 10 }} onPress={exportCsv} />
      <Button title="Restaurar compras" kind="ghost" style={{ marginTop: 10 }} onPress={doRestorePurchases} />

      <Text style={[s.h2, { marginTop: 28, marginBottom: 10 }]}>Acerca de</Text>
      <Button title="Política de privacidad" kind="ghost" onPress={() => Linking.openURL(PRIVACY_URL)} />
      <Text style={[s.muted, { textAlign: 'center', marginTop: 12, fontSize: 12 }]}>
        Versión {Constants.expoConfig?.version ?? '1.0.0'} · Tus datos se guardan en tu teléfono.
      </Text>
    </ScrollView>
  );
}

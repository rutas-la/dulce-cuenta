import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Platform, ScrollView, Text, View } from 'react-native';
import { Button, Chip, Empty, Field, s } from '../../../components/ui';
import { DEFAULT_TEMPLATES, normalizePhone, renderMessage, smsUrl, suggestTemplate, TEMPLATE_LABELS, TemplateKey, whatsappUrl } from '../../../domain/messages';
import { useApp } from '../../../state/AppContext';

export default function MessageScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { orders, items: all, settings } = useApp();
  const order = orders.find((o) => o.id === id);
  const items = all.filter((i) => i.order_id === id).sort((a, b) => a.position - b.position);
  const render = (k: TemplateKey) =>
    order
      ? renderMessage(DEFAULT_TEMPLATES[k], { order, items, businessName: settings.businessName, currency: settings.currency, depositPct: settings.depositPct, roundTo: settings.roundTo })
      : '';
  const [key, setKey] = useState<TemplateKey>(order ? suggestTemplate(order, items) : 'quote');
  const [text, setText] = useState(render(key));
  if (!order) return <Empty title="Pedido no encontrado" text="" />;
  const phone = normalizePhone(order.phone, settings.countryCode);

  const open = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('No se pudo abrir', '¿Tienes WhatsApp instalado?');
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
        <Text style={s.label}>Tipo de mensaje</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 }}>
          {(Object.keys(DEFAULT_TEMPLATES) as TemplateKey[]).map((k) => (
            <Chip key={k} testID={`tpl-${k}`} label={TEMPLATE_LABELS[k]} active={k === key} onPress={() => { setKey(k); setText(render(k)); }} />
          ))}
        </View>
        <Field testID="message-text" label="Mensaje (puedes editarlo)" value={text} onChangeText={setText} multiline maxLength={2000} style={{ minHeight: 180 }} />
        {!phone ? (
          <Text style={[s.muted, { marginBottom: 12 }]}>
            {order.phone ? 'El teléfono no parece válido; ' : 'Este pedido no tiene teléfono; '}
            WhatsApp te pedirá elegir el contacto.
          </Text>
        ) : null}
        <Button testID="send-whatsapp" title="Abrir WhatsApp" kind="whatsapp" onPress={() => open(whatsappUrl(phone, text))} />
        <Button title="Enviar por SMS" kind="ghost" style={{ marginTop: 6 }} onPress={() => open(smsUrl(phone ? `+${phone}` : null, text))} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

import { useState, type ReactNode } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';

export const C = { ink: '#101d18', ink2: '#4a5a52', ink3: '#68776e', night: '#0f1b30', paper: '#f3f7ec', mist: '#e9f0de', lime: '#b9f041', sun: '#ffe01f', white: '#fff', line: '#101d1840', danger: '#b4301a', soft: '#fde9e4' };
export const money = (n: number) => '$ ' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export const T = ({ children, s = 15, c = C.ink, d, b }: { children: ReactNode; s?: number; c?: string; d?: boolean; b?: boolean }) =>
  <Text style={{ fontSize: s, color: c, fontFamily: d ? 'Gabarito_700Bold' : b ? 'RedditSans_700Bold' : 'RedditSans_400Regular' }}>{children}</Text>;

export const Tap = ({ onPress, style, children, label }: { onPress?: () => void; style?: StyleProp<ViewStyle>; children: ReactNode; label?: string }) =>
  <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={!onPress}
    style={({ pressed }) => [style, pressed && { opacity: 0.75, transform: [{ scale: 0.97 }] }]}>{children}</Pressable>;

export const Chips = ({ items, value, onChange }: { items: [string, string][]; value: string; onChange: (v: string) => void }) =>
  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={st.seg}>
    {items.map(([k, l]) => <Tap key={k} onPress={() => onChange(k)} style={[st.chip, value === k && { backgroundColor: C.night }]}>
      <T s={13} b c={value === k ? C.white : C.ink2}>{l}</T></Tap>)}
  </ScrollView>;

export const Row = ({ title, sub, right, warn, onPress }: { title: string; sub?: string; right?: string; warn?: boolean; onPress?: () => void }) =>
  <Tap onPress={onPress} style={[st.card, st.row, warn && { backgroundColor: C.soft }]}>
    <View style={{ flex: 1 }}><T b>{title}</T>{sub ? <T s={13} c={C.ink3}>{sub}</T> : null}</View>
    {right ? <T d s={17} c={warn ? C.danger : C.ink}>{right}</T> : null}
  </Tap>;

export type Field = { key: string; label: string; numeric?: boolean; optional?: boolean; initial?: string; options?: [string, string][] };
export type FormSpec = { title: string; fields: Field[]; save: (v: Record<string, string>) => Promise<unknown> };

export function Sheet({ spec, close }: { spec: FormSpec; close: () => void }) {
  const [v, set] = useState<Record<string, string>>(() => Object.fromEntries(spec.fields.map(f => [f.key, f.initial ?? ''])));
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const bad = spec.fields.find(f => (!f.optional && !v[f.key].trim()) || (f.numeric && !/^\d{0,9}$/.test(v[f.key])));
    if (bad) return Alert.alert('Revisa el campo', bad.label);
    setBusy(true);
    try { await spec.save(v); close(); }
    catch (e) {
      const m = String(e);
      Alert.alert('No se pudo guardar', m.includes('stock') ? 'No hay existencias suficientes.' : m.includes('UNIQUE') ? 'Ese nombre ya existe.' : 'Inténtalo de nuevo.');
      setBusy(false);
    }
  };
  return <Modal transparent animationType="slide" onRequestClose={close}>
    <KeyboardAvoidingView behavior="padding" style={st.back}>
      <View style={st.sheet}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>
        <T d s={24}>{spec.title}</T>
        {spec.fields.map(f => <View key={f.key} style={{ gap: 6 }}><T s={13} b c={C.ink2}>{f.label}</T>
          {f.options ? <Chips items={f.options} value={v[f.key]} onChange={x => set({ ...v, [f.key]: x })} />
            : <TextInput accessibilityLabel={f.label} style={st.input} value={v[f.key]} maxLength={60} keyboardType={f.numeric ? 'number-pad' : 'default'} onChangeText={x => set({ ...v, [f.key]: x })} />}
        </View>)}
        <Tap onPress={busy ? undefined : submit} style={st.primary}><T b>Guardar</T></Tap>
        <Tap onPress={close} style={st.ghost}><T b c={C.ink2}>Cancelar</T></Tap>
      </ScrollView></View>
    </KeyboardAvoidingView>
  </Modal>;
}

export const st = StyleSheet.create({
  card: { backgroundColor: C.white, borderRadius: 20, borderWidth: 1, borderColor: C.line, padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  seg: { flexGrow: 1, gap: 4, padding: 4, borderRadius: 99, backgroundColor: C.mist, borderWidth: 1, borderColor: C.line },
  chip: { paddingHorizontal: 16, minHeight: 36, borderRadius: 99, justifyContent: 'center' },
  input: { height: 52, borderRadius: 16, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 16, fontSize: 16, color: C.ink, fontFamily: 'RedditSans_400Regular' },
  primary: { minHeight: 54, borderRadius: 99, backgroundColor: C.lime, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  ghost: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  back: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#101d1866' },
  sheet: { maxHeight: '90%', backgroundColor: C.paper, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 32 },
});

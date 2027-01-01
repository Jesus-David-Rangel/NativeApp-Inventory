import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Share, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Gabarito_700Bold } from '@expo-google-fonts/gabarito';
import { RedditSans_400Regular, RedditSans_700Bold } from '@expo-google-fonts/reddit-sans';
import { ArrowLeftRight, Bell, House, Layers, Package, Plus, type LucideIcon } from 'lucide-react-native';
import { load, migrate, type Data, type Named, type Product } from './src/db';
import { C, Chips, money, Row, Sheet, st, T, Tap, type FormSpec } from './src/ui';

const TABS: [string, LucideIcon][] = [['Inicio', House], ['Productos', Package], ['Movimientos', ArrowLeftRight], ['Alertas', Bell], ['Más', Layers]];
type Item = { key: string; title: string; sub?: string; right?: string; warn?: boolean; onPress?: () => void };

function Main() {
  const db = useSQLiteContext();
  const [data, setData] = useState<Data>();
  const [tab, setTab] = useState('Inicio');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [more, setMore] = useState('cat');
  const [form, setForm] = useState<FormSpec>();
  const refresh = useCallback(() => load(db).then(setData), [db]);
  useEffect(() => { refresh(); }, [refresh]);
  if (!data) return null;
  const { products, categories, suppliers, movements } = data;

  const opts = (l: Named[]): [string, string][] => [['', 'Ninguno'], ...l.map(x => [String(x.id), x.name] as [string, string])];
  const editProduct = (p?: Product) => setForm({
    title: p ? 'Editar producto' : 'Nuevo producto',
    fields: [
      { key: 'name', label: 'Nombre', initial: p?.name },
      { key: 'price', label: 'Precio', numeric: true, initial: p && String(p.price) },
      { key: 'min', label: 'Existencia mínima', numeric: true, initial: String(p?.min ?? 5) },
      { key: 'cat', label: 'Categoría', optional: true, options: opts(categories), initial: String(p?.category_id ?? '') },
      { key: 'sup', label: 'Proveedor', optional: true, options: opts(suppliers), initial: String(p?.supplier_id ?? '') },
    ],
    save: async v => {
      const a = [v.name.trim(), +v.price, +v.min, +v.cat || null, +v.sup || null];
      await (p ? db.runAsync('UPDATE products SET name=?,price=?,min=?,category_id=?,supplier_id=? WHERE id=?', ...a, p.id)
        : db.runAsync('INSERT INTO products(name,price,min,category_id,supplier_id) VALUES(?,?,?,?,?)', ...a));
      await refresh();
    },
  });
  const move = (p: Product) => setForm({
    title: p.name,
    fields: [
      { key: 'type', label: 'Tipo', options: [['1', 'Entrada'], ['-1', 'Salida']], initial: '1' },
      { key: 'qty', label: `Cantidad (hay ${p.stock})`, numeric: true },
      { key: 'note', label: 'Nota', optional: true },
    ],
    save: async v => {
      if (!+v.qty) throw new Error('qty');
      await db.runAsync('INSERT INTO movements(product_id,qty,note) VALUES(?,?,?)', p.id, +v.type * +v.qty, v.note.trim());
      await refresh();
    },
  });
  const addNamed = (table: 'categories' | 'suppliers') => setForm({
    title: table === 'categories' ? 'Nueva categoría' : 'Nuevo proveedor',
    fields: [{ key: 'name', label: 'Nombre' }, ...(table === 'suppliers' ? [{ key: 'phone', label: 'Teléfono', optional: true }] : [])],
    save: async v => { await db.runAsync(`INSERT INTO ${table}(name,phone) VALUES(?,?)`, v.name.trim(), v.phone ?? null); await refresh(); },
  });
  const pick = (p: Product) => Alert.alert(p.name, `Existencias: ${p.stock}`, [
    { text: 'Cancelar', style: 'cancel' }, { text: 'Editar', onPress: () => editProduct(p) }, { text: 'Entrada o salida', onPress: () => move(p) }]);

  const low = products.filter(p => p.stock <= p.min);
  const value = products.reduce((a, p) => a + p.price * p.stock, 0);
  const prod = (p: Product): Item => ({ key: 'p' + p.id, title: p.name, sub: `${p.category ?? 'Sin categoría'} · ${money(p.price)}`, right: String(p.stock), warn: p.stock <= p.min, onPress: () => pick(p) });
  const moves: Item[] = movements.map(m => ({ key: 'm' + m.id, title: m.name, sub: [m.at.slice(0, 16), m.note].filter(Boolean).join(' · '), right: (m.qty > 0 ? '+' : '') + m.qty, warn: m.qty < 0 }));
  const report = categories.map(c => ({ c: c.name, l: products.filter(p => p.category_id === c.id) }))
    .concat({ c: 'Sin categoría', l: products.filter(p => !p.category_id) }).filter(x => x.l.length);
  const exportCsv = () => Share.share({ message: ['Producto;Categoría;Precio;Existencias', ...products.map(p =>
    [p.name, p.category ?? '', p.price, p.stock].map(x => String(x).replace(/^[=+\-@]|;/g, ' ')).join(';'))].join('\n') });

  const items: Item[] =
    tab === 'Inicio' ? moves.slice(0, 5)
    : tab === 'Productos' ? products.filter(p => p.name.toLocaleLowerCase('es').includes(q.trim().toLocaleLowerCase('es')) && (cat === 'all' || String(p.category_id) === cat)).map(prod)
    : tab === 'Movimientos' ? moves
    : tab === 'Alertas' ? low.map(prod)
    : more === 'rep' ? report.map(x => ({ key: x.c, title: x.c, sub: `${x.l.length} productos`, right: money(x.l.reduce((a, p) => a + p.price * p.stock, 0)) }))
    : (more === 'cat' ? categories : suppliers).map(x => ({ key: String(x.id), title: x.name, sub: x.phone ?? undefined }));

  const add = tab === 'Productos' ? () => editProduct() : tab === 'Más' && more !== 'rep' ? () => addNamed(more === 'cat' ? 'categories' : 'suppliers') : undefined;

  const header = <View style={{ gap: 12, marginBottom: 4 }}>
    <T d s={30}>{tab === 'Inicio' ? 'Negocios' : tab}</T>
    {tab === 'Inicio' && <>
      <View style={s.hero}>
        <T s={13} c="#ffffffb3">Valor del inventario</T><T d s={38} c={C.white}>{money(value)}</T>
        <View style={st.row}>{[['Productos', products.length], ['Por reponer', low.length]].map(([l, n]) =>
          <View key={l} style={s.stat}><T s={12} c="#ffffffb3">{l}</T><T d s={22} c={C.white}>{n}</T></View>)}</View>
      </View>
      <Tap onPress={() => editProduct()} style={st.primary}><T b>Agregar producto</T></Tap>
      <T d s={20}>Últimos movimientos</T>
    </>}
    {tab === 'Productos' && <>
      <TextInput accessibilityLabel="Buscar producto" placeholder="Buscar producto" placeholderTextColor={C.ink3} value={q} onChangeText={setQ} style={st.input} />
      <Chips items={[['all', 'Todos'], ...categories.map(c => [String(c.id), c.name] as [string, string])]} value={cat} onChange={setCat} />
    </>}
    {tab === 'Más' && <>
      <Chips items={[['cat', 'Categorías'], ['sup', 'Proveedores'], ['rep', 'Informes']]} value={more} onChange={setMore} />
      {more === 'rep' && <Tap onPress={exportCsv} style={st.primary}><T b>Compartir CSV</T></Tap>}
    </>}
    {add && <Tap onPress={add} style={[st.card, st.row, { justifyContent: 'center' }]}><Plus size={20} color={C.ink} /><T b>Agregar</T></Tap>}
  </View>;

  return <SafeAreaView style={{ flex: 1, backgroundColor: C.paper }}>
    <StatusBar style="dark" />
    <FlatList data={items} keyExtractor={i => i.key} ListHeaderComponent={header} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 20, gap: 8, paddingBottom: 104 }}
      renderItem={({ item: { key, ...i } }) => <Row {...i} />}
      ListEmptyComponent={<T c={C.ink3}>{tab === 'Alertas' ? 'Todo está por encima del mínimo.' : 'Aún no hay registros.'}</T>} />
    <View style={s.nav}>{TABS.map(([name, Icon]) => {
      const on = tab === name, color = on ? C.white : C.ink2;
      return <Tap key={name} label={name} onPress={() => setTab(name)} style={[s.tab, on && { backgroundColor: C.night }]}>
        <Icon size={20} color={color} /><T s={10} b c={color}>{name}</T></Tap>;
    })}</View>
    {form && <Sheet spec={form} close={() => setForm(undefined)} />}
  </SafeAreaView>;
}

export default function App() {
  const [ready] = useFonts({ Gabarito_700Bold, RedditSans_400Regular, RedditSans_700Bold });
  if (!ready) return null;
  return <SafeAreaProvider><SQLiteProvider databaseName="negocios.db" onInit={migrate}><Main /></SQLiteProvider></SafeAreaProvider>;
}

const s = StyleSheet.create({
  hero: { backgroundColor: C.night, borderRadius: 28, padding: 20, gap: 10 },
  stat: { flex: 1, borderRadius: 18, borderWidth: 1, borderColor: '#ffffff1f', backgroundColor: '#ffffff14', padding: 12 },
  nav: { position: 'absolute', left: 14, right: 14, bottom: 24, flexDirection: 'row', padding: 5, borderRadius: 99, backgroundColor: '#fffffff2', borderWidth: 1, borderColor: C.line, boxShadow: '0 8px 24px #101d1826' },
  tab: { flex: 1, height: 54, borderRadius: 99, alignItems: 'center', justifyContent: 'center', gap: 2 },
});

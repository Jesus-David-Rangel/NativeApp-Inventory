import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, ScrollView, Share, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import Svg, { Path } from 'react-native-svg';
import { Gabarito_700Bold } from '@expo-google-fonts/gabarito';
import { RedditSans_400Regular, RedditSans_700Bold } from '@expo-google-fonts/reddit-sans';
import { ArrowDownLeft, ArrowUpRight, ChartColumn, Eye, EyeOff, House, Layers, Minus, NotebookPen, Plus, Smartphone, Store } from 'lucide-react-native';
import { loadAll, migrateMoney, type All, type Client, type Product } from './src/db';
import { C, Chips, money, Row, Sheet, st, T, Tap, type Field, type FormSpec } from './src/ui';

const TABS = [['Inicio', House], ['Ventas', Store], ['Finanzas', ChartColumn], ['Fiados', NotebookPen], ['Más', Layers]] as const;
const GREEN = '#3d6f0d', BLUE = '#2f57c4';
const day = (back = 0) => { const d = new Date(); d.setDate(d.getDate() - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const sum = (l: { amount: number }[]) => l.reduce((a, x) => a + x.amount, 0);
const opt = (l: string[]) => l.map(x => [x, x] as [string, string]);
const IN = ['Ventas', 'Recargas', 'Domicilios', 'Abono de fiado', 'Otros ingresos'], OUT = ['Mercancía', 'Servicios', 'Arriendo', 'Otros gastos'];

const Empty = ({ img, title, text }: { img: number; title: string; text: string }) => <View style={s.empty}>
  <Image source={img} style={{ width: 176, height: 110 }} resizeMode="contain" /><T d s={20}>{title}</T><T s={14} c={C.ink2}>{text}</T></View>;
const Big = ({ label, onPress, white }: { label: string; onPress: () => void; white?: boolean }) =>
  <Tap onPress={onPress} style={[st.primary, white && { backgroundColor: C.white }]}><T b>{label}</T></Tap>;

function Main() {
  const db = useSQLiteContext();
  const [data, setData] = useState<All>();
  const [tab, setTab] = useState('Inicio');
  const [form, setForm] = useState<FormSpec>();
  const [hide, setHide] = useState(false);
  const [range, setRange] = useState('0');
  const [sales, setSales] = useState('sell');
  const [kind, setKind] = useState('all');
  const [period, setPeriod] = useState('6');
  const [debt, setDebt] = useState('owe');
  const [q, setQ] = useState('');
  const [cart, setCart] = useState<Record<number, number>>({});
  const refresh = useCallback(() => loadAll(db).then(setData), [db]);
  useEffect(() => { refresh(); }, [refresh]);
  if (!data) return null;
  const { txs, clients, products } = data;
  const $ = (n: number) => hide ? '$ ••••' : money(n);
  const since = (n: string) => txs.filter(t => n === 'all' || t.at.slice(0, 10) >= (n === 'month' ? day().slice(0, 8) + '01' : day(+n)));
  const ins = (l: All['txs']) => sum(l.filter(t => t.kind === 'in')), outs = (l: All['txs']) => sum(l.filter(t => t.kind === 'out'));
  const ask = (title: string, fields: Field[], run: (v: Record<string, string>) => Promise<unknown>) =>
    setForm({ title, fields, save: async v => { await run(v); await refresh(); } });

  const amount: Field = { key: 'amount', label: 'Valor', numeric: true };
  const addTx = (k: 'in' | 'out', category?: string) => ask(k === 'in' ? 'Nuevo ingreso' : 'Nuevo gasto',
    [amount, { key: 'cat', label: 'Categoría', options: opt(k === 'in' ? IN : OUT), initial: category ?? (k === 'in' ? IN : OUT)[0] }, { key: 'note', label: 'Nota', optional: true }],
    v => db.runAsync('INSERT INTO txs(kind,category,amount,note) VALUES(?,?,?,?)', k, v.cat, +v.amount, v.note));
  const addClient = () => ask('Cliente nuevo', [{ key: 'name', label: 'Nombre' }], v => db.runAsync('INSERT INTO clients(name) VALUES(?)', v.name.trim()));
  const debtMove = (c: Client, pay: boolean) => ask(`${pay ? 'Abono' : 'Fiado'} · ${c.name}`, [amount], v => db.withTransactionAsync(async () => {
    const n = +v.amount;
    if (!n || (pay && n > c.balance)) throw new Error('valor');
    await db.runAsync('INSERT INTO debts(client_id,amount) VALUES(?,?)', c.id, pay ? -n : n);
    if (pay) await db.runAsync("INSERT INTO txs(kind,category,amount,note) VALUES('in','Abono de fiado',?,?)", n, c.name);
  }));
  const pickClient = (c: Client) => Alert.alert(c.name, `Debe ${money(c.balance)}`, [{ text: 'Cancelar', style: 'cancel' }, { text: 'Abonar', onPress: () => debtMove(c, true) }, { text: 'Fiar', onPress: () => debtMove(c, false) }]);
  const abono = () => { const l = clients.filter(c => c.balance > 0); if (!l.length) return setTab('Fiados');
    ask('Abono', [{ key: 'c', label: 'Cliente', options: l.map(c => [String(c.id), c.name]), initial: String(l[0].id) }, amount], v => db.withTransactionAsync(async () => {
      const c = l.find(x => String(x.id) === v.c)!, n = +v.amount;
      if (!n || n > c.balance) throw new Error('valor');
      await db.runAsync('INSERT INTO debts(client_id,amount) VALUES(?,?)', c.id, -n);
      await db.runAsync("INSERT INTO txs(kind,category,amount,note) VALUES('in','Abono de fiado',?,?)", n, c.name);
    })); };

  const addProduct = () => ask('Agregar producto', [{ key: 'name', label: 'Nombre' }, { key: 'price', label: 'Precio', numeric: true }, { key: 'stock', label: 'Existencias', numeric: true }, { key: 'min', label: 'Mínimo', numeric: true, initial: '3' }],
    v => db.withTransactionAsync(async () => {
      const r = await db.runAsync('INSERT INTO products(name,price,min) VALUES(?,?,?)', v.name.trim(), +v.price, +v.min);
      if (+v.stock) await db.runAsync("INSERT INTO movements(product_id,qty,note) VALUES(?,?,'Inicial')", r.lastInsertRowId, +v.stock);
    }));
  const restock = (p: Product) => ask(p.name, [{ key: 'type', label: 'Tipo', options: [['1', 'Entrada'], ['-1', 'Salida']], initial: '1' }, { key: 'qty', label: `Cantidad (hay ${p.stock})`, numeric: true }],
    async v => { if (+v.qty) await db.runAsync('INSERT INTO movements(product_id,qty) VALUES(?,?)', p.id, +v.type * +v.qty); });
  const total = products.reduce((a, p) => a + p.price * (cart[p.id] ?? 0), 0);
  const charge = async () => {
    try {
      await db.withTransactionAsync(async () => {
        for (const p of products) if (cart[p.id]) await db.runAsync("INSERT INTO movements(product_id,qty,note) VALUES(?,?,'Venta')", p.id, -cart[p.id]);
        await db.runAsync("INSERT INTO txs(kind,category,amount,note) VALUES('in','Ventas',?,?)", total, products.filter(p => cart[p.id]).map(p => p.name).join(', '));
      });
      setCart({}); await refresh();
    } catch { Alert.alert('No se pudo cobrar', 'Revisa las existencias y el precio.'); }
  };

  const txRows = (l: All['txs']) => l.slice(0, 60).map(t => <View key={t.id} style={[st.card, st.row, { padding: 10 }]}>
    <View style={s.icon}><Store size={20} color={GREEN} /></View>
    <View style={{ flex: 1 }}><T b>{t.category}</T><T s={12} c={C.ink3}>{[t.at.slice(5, 16), t.note].filter(Boolean).join(', ')}</T></View>
    <T d c={t.kind === 'in' ? GREEN : BLUE}>{(t.kind === 'in' ? '+' : '−') + $(t.amount)}</T></View>);
  const seg = (items: [string, string][], value: string, on: (v: string) => void) => <View style={st.seg}>{items.map(([k, l]) =>
    <Tap key={k} onPress={() => on(k)} style={[st.chip, { flexGrow: 1, alignItems: 'center' }, k === value && { backgroundColor: C.night }]}><T s={13} b c={k === value ? C.white : C.ink2}>{l}</T></Tap>)}</View>;

  const home = () => { const l = since(range); const week = [6, 5, 4, 3, 2, 1, 0].map(n => { const x = txs.filter(t => t.at.startsWith(day(n))); return [ins(x), outs(x), n]; }); const max = Math.max(1, ...week.flatMap(w => [w[0], w[1]]));
    return <>
      <View style={st.row}><Image source={require('./assets/avatar.png')} style={s.avatar} />
        <View style={{ flex: 1 }}><T s={13} c={C.ink3}>Hola</T><T d s={19}>Mi tienda</T></View>
        <Tap label="Ocultar valores" onPress={() => setHide(!hide)} style={s.round}>{hide ? <EyeOff size={20} color={C.ink} /> : <Eye size={20} color={C.ink} />}</Tap></View>
      <View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
          <View style={s.notch}><T s={13} c="#ffffffb3">Te queda hoy</T></View>
          <Svg width={40} height={46}><Path d="M0 0C22 0 18 46 40 46L0 46Z" fill={C.night} /></Svg>
          <View style={{ flex: 1, paddingBottom: 6 }}>{seg([['0', 'Hoy'], ['6', '7 días'], ['month', 'Mes']], range, setRange)}</View>
        </View>
        <View style={s.hero}><T d s={42} c={C.white}>{$(ins(l) - outs(l))}</T>
          <T s={13} c="#ffffffb3">Ayer vendiste {$(sum(txs.filter(t => t.at.startsWith(day(1)) && t.category === 'Ventas')))}</T>
          <View style={[st.row, { marginTop: 14 }]}>{([['Entró', ins(l), ArrowDownLeft, C.lime], ['Salió', outs(l), ArrowUpRight, '#4a82f7']] as const).map(([n, v, I, bg]) =>
            <View key={n} style={s.stat}><View style={[s.dot, { backgroundColor: bg }]}><I size={18} color={bg === C.lime ? C.ink : C.white} /></View><View><T s={12} c="#ffffffb3">{n}</T><T b c={C.white}>{$(v)}</T></View></View>)}</View>
        </View>
        <View style={s.sun}><T s={13} b>Tu caja se actualiza con cada venta</T></View>
      </View>
      <View style={[st.card, st.row]}><View style={{ flex: 1 }}><T d s={17}>Por cobrar en fiados</T><T s={12} c={C.ink3}>Aún no es dinero en caja</T></View><T d s={18}>{$(clients.reduce((a, c) => a + c.balance, 0))}</T></View>
      <View style={[st.row, { gap: 10 }]}>{([['Venta', Plus, () => addTx('in')], ['Gasto', Minus, () => addTx('out')], ['Recarga', Smartphone, () => addTx('in', 'Recargas')], ['Abono', NotebookPen, abono]] as const).map(([n, I, go], i) =>
        <View key={n} style={{ flex: 1 }}><Tap onPress={go} style={[s.action, !i && { backgroundColor: C.lime }]}><View style={[s.dot, { backgroundColor: i ? C.mist : C.night }]}><I size={18} color={i ? C.ink : C.white} /></View><T s={13} b>{n}</T></Tap></View>)}</View>
      <T d s={20}>Tu semana</T>
      <View style={[st.card, { flexDirection: 'row', height: 170, alignItems: 'flex-end' }]}>{week.map(([a, b, n]) => <View key={n} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 112 }}><View style={[s.bar, { height: 3 + 108 * a / max, backgroundColor: '#5a9a12' }]} /><View style={[s.bar, { height: 3 + 108 * b / max, backgroundColor: BLUE }]} /></View>
        <T s={11} c={C.ink3}>{n ? day(n).slice(8) : 'Hoy'}</T></View>)}</View>
    </>; };

  const ventas = () => <>
    <T d s={30}>Ventas</T>{seg([['sell', 'Vender'], ['hist', 'Historial'], ['prod', 'Productos']], sales, setSales)}
    {sales === 'hist' ? txRows(txs.filter(t => t.category === 'Ventas')) : !products.length ? <><Empty img={require('./assets/ventas.png')} title="Tu catálogo está vacío" text="Agrega un producto para empezar a vender." /><Big white label="+  Agregar producto" onPress={addProduct} /></> : <>
      {products.map(p => <Row key={p.id} title={p.name} sub={`${money(p.price)} · ${p.stock} en existencia`} warn={p.stock <= p.min} right={sales === 'sell' && cart[p.id] ? `× ${cart[p.id]}` : undefined}
        onPress={() => sales === 'prod' ? restock(p) : setCart({ ...cart, [p.id]: Math.min(p.stock, (cart[p.id] ?? 0) + 1) })} />)}
      {sales === 'prod' ? <Big white label="+  Agregar producto" onPress={addProduct} /> : total > 0 && <><Big label={`Cobrar ${money(total)}`} onPress={charge} /><Big white label="Vaciar" onPress={() => setCart({})} /></>}
    </>}
  </>;

  const finanzas = () => { const l = since(period).filter(t => (kind === 'all' || t.kind === kind) && `${t.category} ${t.note} ${t.amount}`.toLowerCase().includes(q.toLowerCase()));
    return <>
      <T d s={30}>Movimientos</T>
      <TextInput style={[st.input, { borderRadius: 99 }]} placeholder="Nota, categoría o valor" placeholderTextColor={C.ink3} value={q} onChangeText={setQ} />
      {seg([['all', 'Todos'], ['in', 'Ingresos'], ['out', 'Egresos']], kind, setKind)}
      <Chips items={[['0', 'Hoy'], ['6', '7 días'], ['month', 'Este mes'], ['all', 'Todo']]} value={period} onChange={setPeriod} />
      <View style={[st.card, st.row]}>{([['Entró', ins(l), GREEN], ['Salió', outs(l), BLUE], ['Queda', ins(l) - outs(l), C.ink]] as const).map(([n, v, c]) => <View key={n} style={{ flex: 1, alignItems: 'center' }}><T s={12} c={C.ink3}>{n}</T><T d c={c}>{$(v)}</T></View>)}</View>
      {txRows(l)}
      <Big white label="Compartir informe" onPress={() => Share.share({ message: `Informe\nEntró ${money(ins(l))}\nSalió ${money(outs(l))}\nQueda ${money(ins(l) - outs(l))}` })} />
    </>; };

  const fiados = () => { const l = clients.filter(c => (debt === 'all' || (debt === 'owe') === c.balance > 0) && c.name.toLowerCase().includes(q.toLowerCase()));
    return <>
      <T d s={30}>Fiados</T>
      <View style={[s.hero, { borderRadius: 28 }]}><T s={13} c="#ffffffb3">Cuentas por cobrar</T><T d s={36} c={C.white}>{$(clients.reduce((a, c) => a + c.balance, 0))}</T><T c={C.white}>{clients.filter(c => c.balance > 0).length} clientes con saldo</T></View>
      {seg([['owe', 'Deben'], ['paid', 'Saldados'], ['all', 'Todos']], debt, setDebt)}
      <TextInput style={st.input} placeholder="Buscar cliente" placeholderTextColor={C.ink3} value={q} onChangeText={setQ} />
      {l.length ? l.map(c => <Row key={c.id} title={c.name} right={$(c.balance)} onPress={() => pickClient(c)} />) : <Empty img={require('./assets/fiados.png')} title="Sin clientes aquí" text="Crea un cliente o cambia el filtro." />}
      <Big label="+  Cliente nuevo" onPress={addClient} />
    </>; };

  const mas = () => <>
    <T d s={30}>Tienda</T>
    <View style={[s.profile, st.row]}><Image source={require('./assets/avatar.png')} style={[s.avatar, { width: 64, height: 64, borderRadius: 32 }]} /><View><T d s={20}>Mi tienda</T><T s={13}>Datos guardados en este teléfono</T></View></View>
    <T d s={18}>Por reponer</T>
    {products.filter(p => p.stock <= p.min).map(p => <Row key={p.id} warn title={p.name} right={String(p.stock)} onPress={() => restock(p)} />)}
    <T d s={18}>Categorías</T>
    <View style={[st.card, { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }]}>{[...IN, ...OUT].map(x => <View key={x} style={s.tag}><T s={13}>{x}</T></View>)}</View>
  </>;

  return <SafeAreaView style={{ flex: 1, backgroundColor: C.paper }}>
    <StatusBar style="dark" />
    <ScrollView key={tab} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 180 }}>
      {tab === 'Inicio' ? home() : tab === 'Ventas' ? ventas() : tab === 'Finanzas' ? finanzas() : tab === 'Fiados' ? fiados() : mas()}
    </ScrollView>
    {tab === 'Finanzas' && <View style={s.fab}><Big label="+  Ingreso o egreso" onPress={() => Alert.alert('¿Qué vas a registrar?', undefined, [{ text: 'Egreso', onPress: () => addTx('out') }, { text: 'Ingreso', onPress: () => addTx('in') }], { cancelable: true })} /></View>}
    <View style={s.nav}>{TABS.map(([n, I]) => { const on = n === tab, c = on ? C.white : C.ink2;
      return <Tap key={n} label={n} onPress={() => { setTab(n); setQ(''); }} style={[s.tab, on && { backgroundColor: C.night }]}><I size={20} color={c} /><T s={11} b c={c}>{n}</T></Tap>; })}</View>
    {form && <Sheet spec={form} close={() => setForm(undefined)} />}
  </SafeAreaView>;
}

export default function App() {
  const [ready] = useFonts({ Gabarito_700Bold, RedditSans_400Regular, RedditSans_700Bold });
  if (!ready) return null;
  return <SafeAreaProvider><SQLiteProvider databaseName="negocios.db" onInit={migrateMoney}><Main /></SQLiteProvider></SafeAreaProvider>;
}

const s = StyleSheet.create({
  avatar: { width: 48, height: 48, borderRadius: 24 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  notch: { width: 132, height: 46, backgroundColor: C.night, borderTopLeftRadius: 28, paddingLeft: 20, justifyContent: 'flex-end' },
  hero: { backgroundColor: C.night, borderTopRightRadius: 28, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, padding: 20, paddingTop: 8, zIndex: 1 },
  sun: { backgroundColor: C.sun, marginTop: -28, paddingTop: 44, paddingBottom: 14, paddingHorizontal: 20, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  stat: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', padding: 10, borderRadius: 18, borderWidth: 1, borderColor: '#ffffff1f', backgroundColor: '#ffffff14' },
  dot: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  action: { height: 80, borderRadius: 22, backgroundColor: C.white, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', gap: 5 },
  bar: { width: 9, borderRadius: 5 },
  icon: { width: 44, height: 44, borderRadius: 16, backgroundColor: '#e3f2c6', alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 28 },
  profile: { backgroundColor: C.lime, borderRadius: 28, padding: 16 },
  tag: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 99, borderWidth: 1, borderColor: C.line },
  fab: { position: 'absolute', left: 16, right: 16, bottom: 104 },
  nav: { position: 'absolute', left: 14, right: 14, bottom: 24, flexDirection: 'row', padding: 5, borderRadius: 99, backgroundColor: '#fffffff2', borderWidth: 1, borderColor: C.line, boxShadow: '0 8px 24px #101d1826' },
  tab: { flex: 1, height: 54, borderRadius: 99, alignItems: 'center', justifyContent: 'center', gap: 2 },
});

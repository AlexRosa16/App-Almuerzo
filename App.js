import AsyncStorage from "@react-native-async-storage/async-storage";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

const STORAGE_KEY = "bote-almuerzo:v1";

const DEFAULT_PEOPLE = ["Angel", "Alex", "Juan", "Alfredo"].map((name) => ({
  id: createId(name),
  name,
  contributedCents: 0,
}));

const DEFAULT_PRODUCTS = [
  ["Papas", 190],
  ["Tinto de verano", 150],
  ["Cerveza pack de 6", 774],
  ["Cacahuetes", 1000],
  ["Olivas", 1000],
].map(([name, priceCents]) => ({
  id: createId(name),
  name,
  priceCents,
}));

const DEFAULT_STATE = {
  poolCents: 0,
  people: DEFAULT_PEOPLE,
  products: DEFAULT_PRODUCTS,
  history: [],
};

function createId(seed = "item") {
  return `${seed.toString().toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}-${Math.random()
    .toString(16)
    .slice(2)}`;
}

function formatMoney(cents) {
  const safeCents = Number.isFinite(cents) ? cents : 0;
  const sign = safeCents < 0 ? "-" : "";
  const absoluteCents = Math.abs(safeCents);
  const euros = Math.floor(absoluteCents / 100);
  const decimals = String(absoluteCents % 100).padStart(2, "0");
  return `${sign}${euros},${decimals} €`;
}

function parseMoneyToCents(value) {
  if (typeof value !== "string") return null;
  const normalized = value.trim().replace("€", "").replace("'", ".").replace(",", ".");
  if (!normalized) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed * 100);
}

function formatInputValue(cents) {
  return (cents / 100).toFixed(2).replace(".", ",");
}

function formatHistoryDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

function mergeSavedState(savedState) {
  if (!savedState || typeof savedState !== "object") return DEFAULT_STATE;
  return {
    poolCents: Number.isFinite(savedState.poolCents) ? savedState.poolCents : 0,
    people: Array.isArray(savedState.people) && savedState.people.length ? savedState.people : DEFAULT_PEOPLE,
    products:
      Array.isArray(savedState.products) && savedState.products.length ? savedState.products : DEFAULT_PRODUCTS,
    history: Array.isArray(savedState.history) ? savedState.history : [],
  };
}

export default function App() {
  const [appState, setAppState] = useState(DEFAULT_STATE);
  const [isReady, setIsReady] = useState(false);
  const [newPersonName, setNewPersonName] = useState("");
  const [manualPool, setManualPool] = useState("");
  const [productDrafts, setProductDrafts] = useState({});

  const totalContributed = useMemo(
    () => appState.people.reduce((total, person) => total + (person.contributedCents || 0), 0),
    [appState.people]
  );

  useEffect(() => {
    let isMounted = true;

    async function loadState() {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (!isMounted) return;
        if (raw) {
          setAppState(mergeSavedState(JSON.parse(raw)));
        }
      } catch (error) {
        Alert.alert("No se pudo cargar", "He creado un bote nuevo porque los datos guardados no se pudieron leer.");
      } finally {
        if (isMounted) setIsReady(true);
      }
    }

    loadState();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isReady) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(appState)).catch(() => {
      Alert.alert("No se pudo guardar", "Revisa el almacenamiento del dispositivo.");
    });
  }, [appState, isReady]);

  useEffect(() => {
    setProductDrafts((currentDrafts) => {
      const nextDrafts = {};
      appState.products.forEach((product) => {
        nextDrafts[product.id] = currentDrafts[product.id] ?? formatInputValue(product.priceCents);
      });
      return nextDrafts;
    });
  }, [appState.products]);

  function addEuro(personId) {
    setAppState((current) => ({
      ...current,
      poolCents: current.poolCents + 100,
      people: current.people.map((person) =>
        person.id === personId
          ? { ...person, contributedCents: (person.contributedCents || 0) + 100 }
          : person
      ),
    }));
  }

  function addPerson() {
    const name = newPersonName.trim();
    if (!name) return;
    setAppState((current) => ({
      ...current,
      people: [...current.people, { id: createId(name), name, contributedCents: 0 }],
    }));
    setNewPersonName("");
  }

  function buyProduct(product) {
    if (appState.poolCents < product.priceCents) {
      Alert.alert("Bote insuficiente", `Faltan ${formatMoney(product.priceCents - appState.poolCents)}.`);
      return;
    }

    setAppState((current) => ({
      ...current,
      poolCents: current.poolCents - product.priceCents,
      history: [
        {
          id: createId(product.name),
          productName: product.name,
          priceCents: product.priceCents,
          date: new Date().toISOString(),
        },
        ...current.history,
      ],
    }));
  }

  function updateProductPrice(productId) {
    const cents = parseMoneyToCents(productDrafts[productId]);
    if (cents === null) {
      Alert.alert("Precio no válido", "Escribe un precio tipo 1,90 o 1.90.");
      return;
    }

    setAppState((current) => ({
      ...current,
      products: current.products.map((product) =>
        product.id === productId ? { ...product, priceCents: cents } : product
      ),
    }));
  }

  function setPoolValue() {
    const cents = parseMoneyToCents(manualPool);
    if (cents === null) {
      Alert.alert("Importe no válido", "Escribe un importe tipo 12,50.");
      return;
    }
    setAppState((current) => ({ ...current, poolCents: cents }));
    setManualPool("");
  }

  function emptyPool() {
    Alert.alert("Vaciar bote", "El bote quedará a 0 €. El historial se mantiene.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Vaciar",
        style: "destructive",
        onPress: () => setAppState((current) => ({ ...current, poolCents: 0 })),
      },
    ]);
  }

  function clearHistory() {
    Alert.alert("Limpiar historial", "Se borrarán todas las compras guardadas.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Borrar",
        style: "destructive",
        onPress: () => setAppState((current) => ({ ...current, history: [] })),
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            <View>
              <Text style={styles.kicker}>Bote Almuerzo</Text>
              <Text style={styles.title}>Caja compartida</Text>
            </View>
            <View style={styles.savedBadge}>
              <MaterialCommunityIcons name="content-save-check-outline" size={18} color="#286a4b" />
              <Text style={styles.savedBadgeText}>Guardado</Text>
            </View>
          </View>

          <View style={styles.balancePanel}>
            <Text style={styles.balanceLabel}>Bote actual</Text>
            <Text style={styles.balanceValue}>{formatMoney(appState.poolCents)}</Text>
            <View style={styles.balanceStats}>
              <View>
                <Text style={styles.statLabel}>Aportado</Text>
                <Text style={styles.statValue}>{formatMoney(totalContributed)}</Text>
              </View>
              <View>
                <Text style={styles.statLabel}>Compras</Text>
                <Text style={styles.statValue}>{appState.history.length}</Text>
              </View>
            </View>
            <View style={styles.manualRow}>
              <TextInput
                keyboardType="decimal-pad"
                onChangeText={setManualPool}
                placeholder="Poner bote"
                placeholderTextColor="#8a8f85"
                style={styles.input}
                value={manualPool}
              />
              <IconButton icon="check" label="Aplicar importe" onPress={setPoolValue} />
              <IconButton danger icon="trash-can-outline" label="Vaciar bote" onPress={emptyPool} />
            </View>
          </View>

          <SectionTitle icon="account-group-outline" title="Personas" />
          <View style={styles.peopleGrid}>
            {appState.people.map((person) => (
              <View key={person.id} style={styles.personCard}>
                <View style={styles.personInfo}>
                  <Text style={styles.personName}>{person.name}</Text>
                  <Text style={styles.personAmount}>{formatMoney(person.contributedCents || 0)}</Text>
                </View>
                <Pressable style={styles.addEuroButton} onPress={() => addEuro(person.id)}>
                  <MaterialCommunityIcons name="plus" size={18} color="#ffffff" />
                  <Text style={styles.addEuroText}>1 €</Text>
                </Pressable>
              </View>
            ))}
          </View>
          <View style={styles.addPersonRow}>
            <TextInput
              autoCapitalize="words"
              onChangeText={setNewPersonName}
              onSubmitEditing={addPerson}
              placeholder="Nueva persona"
              placeholderTextColor="#8a8f85"
              returnKeyType="done"
              style={styles.input}
              value={newPersonName}
            />
            <IconButton icon="account-plus-outline" label="Agregar persona" onPress={addPerson} />
          </View>

          <SectionTitle icon="cart-outline" title="Productos" />
          <View style={styles.productList}>
            {appState.products.map((product) => (
              <View key={product.id} style={styles.productCard}>
                <View style={styles.productHeader}>
                  <Text style={styles.productName}>{product.name}</Text>
                  <Text style={styles.productPrice}>{formatMoney(product.priceCents)}</Text>
                </View>
                <View style={styles.productActions}>
                  <TextInput
                    keyboardType="decimal-pad"
                    onChangeText={(text) =>
                      setProductDrafts((current) => ({ ...current, [product.id]: text }))
                    }
                    onSubmitEditing={() => updateProductPrice(product.id)}
                    placeholder="Precio"
                    placeholderTextColor="#8a8f85"
                    style={[styles.input, styles.priceInput]}
                    value={productDrafts[product.id] ?? ""}
                  />
                  <IconButton icon="pencil-outline" label="Guardar precio" onPress={() => updateProductPrice(product.id)} />
                  <Pressable style={styles.buyButton} onPress={() => buyProduct(product)}>
                    <MaterialCommunityIcons name="cart-check" size={19} color="#ffffff" />
                    <Text style={styles.buyButtonText}>Comprar</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>

          <View style={styles.historyHeader}>
            <SectionTitle icon="history" title="Histórico" compact />
            {appState.history.length > 0 ? (
              <IconButton danger icon="delete-sweep-outline" label="Limpiar historial" onPress={clearHistory} />
            ) : null}
          </View>
          {appState.history.length === 0 ? (
            <View style={styles.emptyHistory}>
              <MaterialCommunityIcons name="receipt-text-outline" size={28} color="#767d71" />
              <Text style={styles.emptyHistoryText}>Aún no hay compras.</Text>
            </View>
          ) : (
            <FlatList
              data={appState.history}
              keyExtractor={(item) => item.id}
              scrollEnabled={false}
              renderItem={({ item }) => (
                <View style={styles.historyItem}>
                  <View>
                    <Text style={styles.historyProduct}>{item.productName}</Text>
                    <Text style={styles.historyDate}>{formatHistoryDate(item.date)}</Text>
                  </View>
                  <Text style={styles.historyPrice}>-{formatMoney(item.priceCents)}</Text>
                </View>
              )}
            />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function IconButton({ danger = false, icon, label, onPress }) {
  return (
    <Pressable
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        danger && styles.iconButtonDanger,
        pressed && styles.pressed,
      ]}
    >
      <MaterialCommunityIcons name={icon} size={20} color={danger ? "#923832" : "#1f4e3b"} />
    </Pressable>
  );
}

function SectionTitle({ compact = false, icon, title }) {
  return (
    <View style={[styles.sectionTitle, compact && styles.sectionTitleCompact]}>
      <MaterialCommunityIcons name={icon} size={21} color="#30473d" />
      <Text style={styles.sectionTitleText}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f7f2",
  },
  keyboardView: {
    flex: 1,
  },
  content: {
    padding: 18,
    paddingBottom: 36,
  },
  topBar: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 18,
  },
  kicker: {
    color: "#607062",
    fontSize: 13,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  title: {
    color: "#16251e",
    fontSize: 30,
    fontWeight: "800",
    letterSpacing: 0,
    marginTop: 2,
  },
  savedBadge: {
    alignItems: "center",
    backgroundColor: "#e4f1e8",
    borderRadius: 999,
    flexDirection: "row",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  savedBadgeText: {
    color: "#286a4b",
    fontSize: 12,
    fontWeight: "800",
  },
  balancePanel: {
    backgroundColor: "#20382e",
    borderRadius: 8,
    padding: 18,
  },
  balanceLabel: {
    color: "#c5d7cb",
    fontSize: 14,
    fontWeight: "700",
  },
  balanceValue: {
    color: "#ffffff",
    fontSize: 46,
    fontWeight: "900",
    letterSpacing: 0,
    marginTop: 4,
  },
  balanceStats: {
    borderTopColor: "rgba(255,255,255,0.16)",
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 34,
    marginTop: 16,
    paddingTop: 14,
  },
  statLabel: {
    color: "#bdd0c4",
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  statValue: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "800",
    marginTop: 2,
  },
  manualRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    marginTop: 16,
  },
  input: {
    backgroundColor: "#ffffff",
    borderColor: "#d7ddd3",
    borderRadius: 8,
    borderWidth: 1,
    color: "#17231d",
    flex: 1,
    fontSize: 16,
    minHeight: 46,
    paddingHorizontal: 12,
  },
  iconButton: {
    alignItems: "center",
    backgroundColor: "#e7efe8",
    borderColor: "#cbd9cf",
    borderRadius: 8,
    borderWidth: 1,
    height: 46,
    justifyContent: "center",
    width: 46,
  },
  iconButtonDanger: {
    backgroundColor: "#f9e5e2",
    borderColor: "#efc5bf",
  },
  pressed: {
    opacity: 0.74,
    transform: [{ scale: 0.98 }],
  },
  sectionTitle: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    marginBottom: 10,
    marginTop: 24,
  },
  sectionTitleCompact: {
    marginBottom: 0,
    marginTop: 0,
  },
  sectionTitleText: {
    color: "#1e2d25",
    fontSize: 20,
    fontWeight: "800",
  },
  peopleGrid: {
    gap: 10,
  },
  personCard: {
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderColor: "#dde3da",
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 72,
    padding: 12,
  },
  personInfo: {
    flex: 1,
  },
  personName: {
    color: "#17231d",
    fontSize: 18,
    fontWeight: "800",
  },
  personAmount: {
    color: "#657268",
    fontSize: 14,
    fontWeight: "700",
    marginTop: 3,
  },
  addEuroButton: {
    alignItems: "center",
    backgroundColor: "#2f7655",
    borderRadius: 8,
    flexDirection: "row",
    gap: 4,
    justifyContent: "center",
    minHeight: 42,
    minWidth: 78,
    paddingHorizontal: 12,
  },
  addEuroText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "900",
  },
  addPersonRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  productList: {
    gap: 10,
  },
  productCard: {
    backgroundColor: "#ffffff",
    borderColor: "#dde3da",
    borderRadius: 8,
    borderWidth: 1,
    padding: 12,
  },
  productHeader: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 12,
    justifyContent: "space-between",
    marginBottom: 10,
  },
  productName: {
    color: "#17231d",
    flex: 1,
    fontSize: 17,
    fontWeight: "800",
  },
  productPrice: {
    color: "#2f7655",
    fontSize: 17,
    fontWeight: "900",
  },
  productActions: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
  },
  priceInput: {
    maxWidth: 110,
  },
  buyButton: {
    alignItems: "center",
    backgroundColor: "#b2573c",
    borderRadius: 8,
    flexDirection: "row",
    gap: 6,
    height: 46,
    justifyContent: "center",
    paddingHorizontal: 13,
  },
  buyButtonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900",
  },
  historyHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 10,
    marginTop: 24,
  },
  emptyHistory: {
    alignItems: "center",
    backgroundColor: "#edf0e9",
    borderColor: "#dde3da",
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    padding: 16,
  },
  emptyHistoryText: {
    color: "#4d594f",
    fontSize: 15,
    fontWeight: "700",
  },
  historyItem: {
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderColor: "#dde3da",
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
    padding: 12,
  },
  historyProduct: {
    color: "#17231d",
    fontSize: 16,
    fontWeight: "800",
  },
  historyDate: {
    color: "#657268",
    fontSize: 13,
    fontWeight: "600",
    marginTop: 3,
  },
  historyPrice: {
    color: "#b2573c",
    fontSize: 16,
    fontWeight: "900",
  },
});

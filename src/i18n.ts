export type Lang = "en" | "it";

const I18N: Record<Lang, Record<string, string>> = {
  en: {
    fuelAvailabilityTitle: "Fuel Availability",
    fuelAvailabilitySubtitle:
      "Map + ranked list • choose fuel + liters → chance (%) + ETA + queue",
    fuelType: "Fuel type",
    litersNeeded: "Liters needed",
    searchRadiusKm: "Search radius (km)",
    predictButton: "Predict my chance",
    loading: "Loading...",

    enableLocation: "Enable location (GPS) to show nearby stations.",
    waitingForGPS: "Waiting for GPS…",

    nearbyStationsTitle: "Nearby stations (within radius)",
    showingStations: "Showing",
    stations: "station(s)",

    bestOption: "Best option",
    rankedStations: "Ranked stations",
    noResultsTryIncreaseRadius: "No results. Try increasing radius.",

    eta: "ETA",
    queue: "Queue",
    available: "Available",
    queueWait: "Queue wait",
    inQueue: "In queue",

    // Chance bucket labels are handled separately:
    // chanceLabelsByLang

    // Admin
    stationAdmin: "Station Admin",

    login: "Login",
    logout: "Logout",
    signIn: "Sign in",
    signOut: "Sign out",
    email: "Email",
    password: "Password",
    role: "Role",
    youAreNotStationAdmin: "You are not a station admin.",

    editInventoryQueue: "Edit inventory + queue",
    availableLiters: "Available liters",
    burnRate: "Burn rate (L/min)",
    carsInQueue: "Cars in queue",
    serviceRate: "Service rate (cars/min)",
    saveUpdates: "Save updates",

    quickRecord: "Quick record",
    refillFuel: "Refill fuel",
    recordSale: "Record sale",
    refill: "Refill",
    sell: "Sell",

    recentRefills: "Recent Refills",
    recentSales: "Recent Sales",
    noRefillHistory: "No refill history yet.",
    noSalesHistory: "No sales history yet.",

    refillSuccess: "Refilled",
    saleSuccess: "Sold",
    liters: "L",

    // Error fallbacks
    loginFailed: "Login failed",
    failedToLoadDashboard: "Failed to load dashboard",
    saveFailed: "Save failed",
    refillFailed: "Refill failed",
    saleFailed: "Sale failed",
    predictionFailed: "Prediction failed",

    // Public validation messages
    enterLitersGreaterThan0: "Enter liters greater than 0.",
    minChanceRangeError: "Min chance must be between 0 and 100.",
  },

  it: {
    fuelAvailabilityTitle: "Disponibilità Carburante",
    fuelAvailabilitySubtitle:
      "Mappa + classifica • scegli carburante e litri → probabilità (%) + ETA + coda",

    fuelType: "Tipo di carburante",
    litersNeeded: "Litri necessari",
    searchRadiusKm: "Raggio di ricerca (km)",
    predictButton: "Calcola la probabilità",
    loading: "Caricamento…",

    enableLocation: "Abilita la posizione (GPS) per vedere le stazioni vicine.",
    waitingForGPS: "Attendo GPS…",

    nearbyStationsTitle: "Stazioni vicine (entro il raggio)",
    showingStations: "Mostro",
    stations: "stazione/i",

    bestOption: "Migliore opzione",
    rankedStations: "Stazioni in classifica",
    noResultsTryIncreaseRadius: "Nessun risultato. Prova ad aumentare il raggio.",

    eta: "ETA",
    queue: "Coda",
    available: "Disponibile",
    queueWait: "Attesa in coda",
    inQueue: "In coda",

    // Admin
    stationAdmin: "Amministratore Stazione",

    login: "Accedi",
    logout: "Esci",
    signIn: "Accedi",
    signOut: "Esci",
    email: "Email",
    password: "Password",
    role: "Ruolo",
    youAreNotStationAdmin: "Non sei un amministratore di stazione.",

    editInventoryQueue: "Modifica inventario + coda",
    availableLiters: "Litri disponibili",
    burnRate: "Tasso di consumo (L/min)",
    carsInQueue: "Auto in coda",
    serviceRate: "Servizio (auto/min)",
    saveUpdates: "Salva aggiornamenti",

    quickRecord: "Registrazione rapida",
    refillFuel: "Rifornisci",
    recordSale: "Registra vendita",
    refill: "Rifornisci",
    sell: "Vendi",

    recentRefills: "Rifornimenti recenti",
    recentSales: "Vendite recenti",
    noRefillHistory: "Nessuna storia di rifornimenti.",
    noSalesHistory: "Nessuna storia di vendite.",

    refillSuccess: "Rifornito",
    saleSuccess: "Venduto",
    liters: "L",

    // Error fallbacks
    loginFailed: "Accesso non riuscito",
    failedToLoadDashboard: "Caricamento dashboard non riuscito",
    saveFailed: "Salvataggio non riuscito",
    refillFailed: "Rifornimento non riuscito",
    saleFailed: "Vendita non riuscita",
    predictionFailed: "La previsione non è riuscita",

    // Public validation messages
    enterLitersGreaterThan0: "Inserisci litri maggiori di 0.",
    minChanceRangeError: "La probabilità minima deve essere tra 0 e 100.",
  },
};

export function t(lang: Lang, key: string) {
  return I18N[lang][key] ?? key;
}

export const fuelLabelsByLang: Record<Lang, Record<string, string>> = {
  en: { diesel: "Diesel", kerosene: "Kerosene", petrol: "Petrol" },
  it: { diesel: "Gasolio", kerosene: "Cherosene", petrol: "Benzina" },
};

export const chanceLabelsByLang: Record<
  Lang,
  { high: string; medium: string; low: string }
> = {
  en: { high: "High", medium: "Medium", low: "Low" },
  it: { high: "Alta", medium: "Media", low: "Bassa" },
};
import { useEffect, useMemo, useRef, useState } from "react";
import { Map as MapIcon, RadioTower, Calculator, AreaChart, FileText, Settings, Folder, User, LogOut, Bell, Share2, Wifi } from "lucide-react";
import maplibregl from "maplibre-gl";
import HeatmapWorker from "./heatmap.worker.js?worker";

const CUSTOM_EQUIPMENT_ID = "custom";
const PROFILE_SAMPLE_COUNT = 250;
const HEATMAP_BEARING_STEPS = 1440;
const HEATMAP_DISTANCE_STEPS = 400;
const HEATMAP_MAX_SAMPLES_PER_REQUEST = 400; // Not used anymore but kept
const MAPTILER_KEY = import.meta.env.VITE_MAPTILER_KEY;

const MAP_LAYERS = {
  maptilerOutdoor: {
    label: "Topo",
    styleUrl: "https://api.maptiler.com/maps/outdoor-v2/style.json",
    terrain: false,
    attribution: "&copy; MapTiler &copy; OpenStreetMap contributors"
  },
  maptilerSatellite: {
    label: "Satellite",
    styleUrl: "https://api.maptiler.com/maps/hybrid/style.json",
    terrain: false,
    attribution: "&copy; MapTiler &copy; OpenStreetMap contributors"
  },
  maptilerTerrain3d: {
    label: "3D",
    styleUrl: "https://api.maptiler.com/maps/outdoor-v2/style.json",
    terrain: true,
    attribution: "&copy; MapTiler &copy; OpenStreetMap contributors"
  }
};

const EQUIPMENT_CATALOG = {
  antennas: [
    {
      id: "ubiquiti-litebeam-5ac",
      brand: "Ubiquiti",
      name: "LiteBeam 5AC Gen2",
      type: "Parabolique integree",
      gainDbi: 23,
      beamwidthDeg: 7,
      polarization: "Dual linear"
    },
    {
      id: "mikrotik-mant30",
      brand: "MikroTik",
      name: "mANT30 PA",
      type: "Parabolique",
      gainDbi: 30,
      beamwidthDeg: 5,
      polarization: "Dual linear"
    },
    {
      id: "tplink-cpe710",
      brand: "TP-Link",
      name: "CPE710",
      type: "Directionnelle panneau",
      gainDbi: 23,
      beamwidthDeg: 9,
      polarization: "Dual linear"
    },
    {
      id: "cambium-force-300-25",
      brand: "Cambium",
      name: "Force 300-25",
      type: "Parabolique integree",
      gainDbi: 25,
      beamwidthDeg: 7,
      polarization: "Dual slant"
    }
  ],
  radios: [
    {
      id: "ubiquiti-airmax-ac",
      brand: "Ubiquiti",
      name: "airMAX AC Radio",
      frequencyMhz: 5800,
      transmitPowerDbm: 25,
      receiverSensitivityDbm: -75,
      channelWidthMhz: 40
    },
    {
      id: "mikrotik-netmetal-ac2",
      brand: "MikroTik",
      name: "NetMetal ac2",
      frequencyMhz: 5800,
      transmitPowerDbm: 27,
      receiverSensitivityDbm: -77,
      channelWidthMhz: 40
    },
    {
      id: "tplink-cpe710-radio",
      brand: "TP-Link",
      name: "Pharos CPE710 Radio",
      frequencyMhz: 5800,
      transmitPowerDbm: 27,
      receiverSensitivityDbm: -76,
      channelWidthMhz: 40
    },
    {
      id: "cambium-epmp-3000",
      brand: "Cambium",
      name: "ePMP 3000",
      frequencyMhz: 5800,
      transmitPowerDbm: 27,
      receiverSensitivityDbm: -78,
      channelWidthMhz: 40
    }
  ]
};

const CUSTOM_DEFAULTS = {
  equipmentName: "Equipement personnalise",
  frequencyMhz: 5800,
  transmitPowerDbm: 20,
  antennaType: "Directionnelle",
  antennaGainDbi: 20,
  beamwidthDeg: 10,
  receiverSensitivityDbm: -75,
  channelWidthMhz: 20,
  polarization: "Dual linear"
};

const LINK_DEFAULTS = {
  antennaHeightA: 20,
  antennaHeightB: 20,
  systemLossDb: 2,
  noiseFloorDbm: -95,
  receiverNoiseFigureDb: 7,
  earthCurvatureKFactor: 1.33,
  rainRateMmH: 25,
  rainLossDbPerKm: 0.08,
  fresnelClearanceTarget: 60,
  availabilityTarget: 99.5
};

const PROJECT_STORAGE_KEY = "omnifi-plus-projects";
const AUTH_USERS_STORAGE_KEY = "omnifi-plus-users";
const AUTH_SESSION_STORAGE_KEY = "omnifi-plus-session";
const DEFAULT_CENTER = [7.3204, 13.5833];

function createEquipmentConfig(antennaId, radioId) {
  return {
    antennaId,
    radioId,
    custom: { ...CUSTOM_DEFAULTS }
  };
}

function OmnifiLogo() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 80" style={{ height: 32 }}>
      <defs>
        <linearGradient id="logoGrad1" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#5ba3d9" />
          <stop offset="100%" stopColor="#1a6fb5" />
        </linearGradient>
        <linearGradient id="logoGrad2" x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#7ec8e3" />
          <stop offset="100%" stopColor="#2980b9" />
        </linearGradient>
        <linearGradient id="logoGrad3" x1="0.2" y1="0" x2="1" y2="0.8">
          <stop offset="0%" stopColor="#a8dce6" />
          <stop offset="100%" stopColor="#3a9fd5" />
        </linearGradient>
      </defs>

      {/* === Outer circle arc (C-shape, open right) === */}
      <path d="M 52 8 A 32 32 0 1 0 52 72" fill="none" stroke="url(#logoGrad1)" strokeWidth="5.5" strokeLinecap="round" />

      {/* === Middle arc === */}
      <path d="M 48 16 A 24 24 0 1 0 48 64" fill="none" stroke="url(#logoGrad2)" strokeWidth="4.5" strokeLinecap="round" />

      {/* === Inner arc === */}
      <path d="M 44 24 A 16 16 0 1 0 44 56" fill="none" stroke="url(#logoGrad3)" strokeWidth="3.5" strokeLinecap="round" />

      {/* === Antenna tower === */}
      <line x1="40" y1="52" x2="40" y2="35" stroke="#1a6fb5" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="40" cy="33" r="2" fill="#1a6fb5" />

      {/* === Antenna small signal arcs === */}
      <path d="M 33 36 A 9 9 0 0 1 47 36" fill="none" stroke="#3a9fd5" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M 36 38.5 A 5 5 0 0 1 44 38.5" fill="none" stroke="#5bb8d9" strokeWidth="1.4" strokeLinecap="round" />

      {/* === Antenna base (small triangle) === */}
      <path d="M 36 52 L 40 46 L 44 52 Z" fill="#1a6fb5" opacity="0.85" />

      {/* === Text: "mnifi" in dark navy === */}
      <text x="82" y="52" fontFamily="'Inter', 'Segoe UI', Arial, sans-serif" fontWeight="800" fontSize="32" fill="#0c2d48" letterSpacing="-0.5">
        mnifi
      </text>

      {/* === Text: "plus" in lighter blue === */}
      <text x="200" y="52" fontFamily="'Inter', 'Segoe UI', Arial, sans-serif" fontWeight="400" fontSize="32" fill="#2fa4d9" letterSpacing="-0.5">
        plus
      </text>
    </svg>
  );
}

function AuthScreen({ onLogin, onRegister }) {
  const [mode, setMode] = useState("login");
  const [formData, setFormData] = useState({
    fullName: "",
    email: "",
    organization: "",
    password: "",
    confirmPassword: ""
  });
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isRegisterMode = mode === "register";

  function updateField(field, value) {
    setFormData((current) => ({
      ...current,
      [field]: value
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      if (isRegisterMode) {
        await onRegister(formData);
      } else {
        await onLogin(formData);
      }
    } catch (nextError) {
      setError(nextError.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setError("");
  }

  return (
    <main className="auth-page">
      <section className="auth-visual">
        <div className="auth-logo-card">
          <OmnifiLogo />
        </div>
        <div className="auth-copy">
          <p className="auth-eyebrow">Plateforme WISP</p>
          <h1>Planifiez vos reseaux WiFi longue portee avec precision.</h1>
          <p>
            Omnifi Plus centralise les projets, les equipements, les simulations radio
            et les profils topographiques dans un espace de travail securise.
          </p>
        </div>
      </section>

      <section className="auth-card">
        <div className="auth-tabs">
          <button
            type="button"
            className={!isRegisterMode ? "active" : ""}
            onClick={() => switchMode("login")}
          >
            Connexion
          </button>
          <button
            type="button"
            className={isRegisterMode ? "active" : ""}
            onClick={() => switchMode("register")}
          >
            Inscription
          </button>
        </div>

        <div className="auth-heading">
          <h2>{isRegisterMode ? "Creer un compte" : "Se connecter"}</h2>
          <p>
            {isRegisterMode
              ? "Enregistrez votre espace Omnifi Plus local."
              : "Accedez a votre espace de planification."}
          </p>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          {isRegisterMode && (
            <>
              <label>
                Nom complet
                <input
                  type="text"
                  value={formData.fullName}
                  onChange={(event) => updateField("fullName", event.target.value)}
                  placeholder="Ex : Halil HK"
                  required
                />
              </label>

              <label>
                Organisation
                <input
                  type="text"
                  value={formData.organization}
                  onChange={(event) => updateField("organization", event.target.value)}
                  placeholder="Ex : Universite de Ngaoundere"
                />
              </label>
            </>
          )}

          <label>
            Adresse email
            <input
              type="email"
              value={formData.email}
              onChange={(event) => updateField("email", event.target.value)}
              placeholder="nom@exemple.com"
              required
            />
          </label>

          <label>
            Mot de passe
            <input
              type="password"
              value={formData.password}
              onChange={(event) => updateField("password", event.target.value)}
              placeholder="Minimum 6 caracteres"
              required
            />
          </label>

          {isRegisterMode && (
            <label>
              Confirmer le mot de passe
              <input
                type="password"
                value={formData.confirmPassword}
                onChange={(event) => updateField("confirmPassword", event.target.value)}
                placeholder="Repeter le mot de passe"
                required
              />
            </label>
          )}

          {error && <div className="auth-error">{error}</div>}

          <button className="auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting
              ? "Traitement..."
              : isRegisterMode ? "Creer le compte" : "Se connecter"}
          </button>
        </form>

        <p className="auth-note">
          Base locale : les comptes sont stockes dans le navigateur via localStorage.
        </p>
      </section>
    </main>
  );
}

function ApDetailsPopup({ ap, stations, onClose, onDelete, onAddAp, onAddPtp, onAddStation, onUpdateAp }) {
  if (!ap || !ap.position) return null;

  return (
    <div className="ap-details-popup" style={{ left: ap.screenX, top: ap.screenY }}>
      <div className="ap-popup-header">
        <div className="ap-popup-column">
          <span className="ap-popup-label">Nom AP</span>
          <span className="ap-popup-subtext">{ap.name || "Antenne Principale"}</span>
        </div>
        <div className="ap-popup-column">
          <span className="ap-popup-label">Latitude</span>
          <span className="ap-popup-subtext">{ap.position.lat.toFixed(6)}</span>
        </div>
        <div className="ap-popup-column">
          <span className="ap-popup-label">Longitude</span>
          <span className="ap-popup-subtext">{ap.position.lng.toFixed(6)}</span>
        </div>
        <div className="ap-popup-column" style={{ alignItems: "flex-end", flexDirection: "row", gap: "6px" }}>
          <button className="icon-button" style={{ background: "none", border: "none", color: "#64748b", cursor: "pointer", display: "flex", padding: "4px" }} onClick={(e) => { e.stopPropagation(); onClose(); }} title="Fermer">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <button className="ap-popup-trash" onClick={(e) => { e.stopPropagation(); onDelete(); }} title="Supprimer AP">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>
          </button>
        </div>
      </div>

      <div className="ap-popup-divider"></div>

      <div className="ap-popup-angles" style={{ padding: "8px 12px", display: "flex", gap: "12px", background: "#f8fafc" }}>
        <label style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <span className="ap-popup-label" style={{ marginBottom: "4px" }}>Azimut (°) {ap.azimuthDeg == null ? '(Auto)' : ''}</span>
          <input
            type="number"
            min="0"
            max="360"
            placeholder="Auto"
            value={ap.azimuthDeg ?? ""}
            onChange={(e) => onUpdateAp({ azimuthDeg: e.target.value !== "" ? Number(e.target.value) : null })}
            style={{ padding: "4px 8px", borderRadius: "4px", border: "1px solid #cbd5e1", fontSize: "12px" }}
          />
        </label>

        <label style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <span className="ap-popup-label" style={{ marginBottom: "4px" }}>Ouverture (°) {ap.beamwidthDeg == null ? '(Profil)' : ''}</span>
          <input
            type="number"
            min="1"
            max="360"
            placeholder="Profil"
            value={ap.beamwidthDeg ?? ""}
            onChange={(e) => onUpdateAp({ beamwidthDeg: e.target.value !== "" ? Number(e.target.value) : null })}
            style={{ padding: "4px 8px", borderRadius: "4px", border: "1px solid #cbd5e1", fontSize: "12px" }}
          />
        </label>
      </div>

      <div className="ap-popup-divider"></div>

      <div className="ap-popup-stations-header">
        <span>Stations ({stations.length})</span>
        <span>Distance</span>
        <span>état du lien</span>
      </div>

      <div className="ap-popup-station-list">
        {stations.length === 0 ? (
          <span style={{ fontSize: "11px", color: "#94a3b8", fontStyle: "italic" }}>Aucune station</span>
        ) : (
          stations.map((st, i) => (
            <div key={i} className="ap-popup-station-item">
              <div className="ap-popup-column">
                <span className="ap-popup-label" style={{ fontSize: "12px", marginBottom: "2px" }}>{st.name || `Station ${i + 1}`}</span>
                <span className="ap-popup-subtext">{st.equipmentName || "Équipement client"}</span>
              </div>
              <span className="ap-popup-subtext" style={{ paddingLeft: "8px" }}>{st.distance || "- km"}</span>
              <span className="ap-popup-subtext" style={{ paddingLeft: "8px", color: st.statusColor || "#22c55e" }}>{st.status || "Bon"}</span>
            </div>
          ))
        )}
      </div>

      <div className="ap-popup-actions">
        <button className="ap-popup-action-btn" onClick={onAddAp}>+ Ajouter AP</button>
        <button className="ap-popup-action-btn" onClick={onAddPtp}>+ Ajouter PtP</button>
        <button className="ap-popup-action-btn" onClick={onAddStation}>+ Ajouter Station</button>
      </div>
    </div>
  );
}

function App() {
  const [currentUser, setCurrentUser] = useState(() => loadAuthSession());

  async function handleLogin(credentials) {
    const user = await loginUser(credentials);
    setCurrentUser(user);
    return user;
  }

  async function handleRegister(formData) {
    const user = await registerUser(formData);
    setCurrentUser(user);
    return user;
  }

  function handleLogout() {
    localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    setCurrentUser(null);
  }

  if (!currentUser) {
    return (
      <AuthScreen
        onLogin={handleLogin}
        onRegister={handleRegister}
      />
    );
  }

  return (
    <AuthenticatedApp
      currentUser={currentUser}
      onLogout={handleLogout}
    />
  );
}

function AuthenticatedApp({ currentUser, onLogout }) {
  const [activeModule, setActiveModule] = useState("plan");
  const [mapLayer, setMapLayer] = useState("maptilerOutdoor");
  const [showRadioHeatmap, setShowRadioHeatmap] = useState(false);
  const [coverageView, setCoverageView] = useState("signal");

  // === MULTI-AP GRAPH STATE ===
  const [aps, setAps] = useState([
    {
      id: "ap-master-1",
      name: "AP Principal 1",
      mode: "ptp",
      position: null,
      stations: [],
      azimuthDeg: null,
      beamwidthDeg: null
    }
  ]);
  const [activeApId, setActiveApId] = useState("ap-master-1");

  // Backward-compatible mapping for the selected AP (memoized for stable references):
  const selectedAp = useMemo(() => aps.find(a => a.id === activeApId) || aps[0], [aps, activeApId]);
  const networkMode = selectedAp ? selectedAp.mode : "ptp";
  const pointA = useMemo(() => selectedAp ? selectedAp.position : null, [selectedAp]);
  const pointB = useMemo(() => selectedAp && selectedAp.stations.length > 0 ? selectedAp.stations[0].position : null, [selectedAp]);
  const clients = useMemo(() => selectedAp && selectedAp.mode === "ptmp" ? selectedAp.stations.slice(1).map(st => ({ id: st.id, name: st.name, position: st.position })) : [], [selectedAp]);

  const setNetworkMode = (mode) => {
    setAps(prev => prev.map(a => a.id === activeApId ? { ...a, mode } : a));
  };

  const setPointA = (pos) => {
    setAps(prev => prev.map(a => {
      if (a.id === activeApId) {
        return { ...a, position: typeof pos === "function" ? pos(a.position) : pos };
      }
      return a;
    }));
  };

  const setPointB = (pos) => {
    setAps(prev => prev.map(a => {
      if (a.id === activeApId) {
        const sts = [...a.stations];
        if (sts.length === 0) sts.push({ id: crypto.randomUUID(), name: "Site B", position: typeof pos === "function" ? pos(null) : pos });
        else sts[0] = { ...sts[0], position: typeof pos === "function" ? pos(sts[0].position) : pos };
        return { ...a, stations: sts };
      }
      return a;
    }));
  };

  const setClients = (clientsArg) => {
    setAps(prev => prev.map(a => {
      if (a.id === activeApId) {
        const sts = [...a.stations];
        const baseSt = sts.length > 0 ? sts[0] : null;
        let newClients = typeof clientsArg === "function" ? clientsArg(sts.slice(1)) : clientsArg;
        const newStations = baseSt ? [baseSt, ...newClients] : [...newClients];
        return { ...a, stations: newStations };
      }
      return a;
    }));
  };

  const addApNode = (mode, position = null) => {
    const newAp = {
      id: crypto.randomUUID(),
      name: `AP Principal ${aps.length + 1}`,
      mode,
      position, // null = user clicks map to place, or inherit position for tower
      stations: [],
      azimuthDeg: null,
      beamwidthDeg: null
    };
    setAps(prev => [...prev, newAp]);
    setActiveApId(newAp.id);
  };

  const [terrainProfile, setTerrainProfile] = useState([]);
  const [profileStatus, setProfileStatus] = useState("idle");
  const [profileError, setProfileError] = useState("");
  const [heatmapImages, setHeatmapImages] = useState({});
  const [equipmentA, setEquipmentA] = useState(() => (
    createEquipmentConfig("ubiquiti-litebeam-5ac", "ubiquiti-airmax-ac")
  ));
  const [equipmentB, setEquipmentB] = useState(() => (
    createEquipmentConfig("cambium-force-300-25", "cambium-epmp-3000")
  ));
  const [linkSettings, setLinkSettings] = useState(LINK_DEFAULTS);
  const [projects, setProjects] = useState(() => loadProjects());
  const [expertMode, setExpertMode] = useState(true);

  const center = DEFAULT_CENTER;
  const profileA = useMemo(() => buildEquipmentProfile(equipmentA), [equipmentA]);
  const profileB = useMemo(() => buildEquipmentProfile(equipmentB), [equipmentB]);
  const surfaceDistance = pointA && pointB ? getGeodesicDistanceInKm(pointA, pointB) : null;
  const endpointElevations = terrainProfile.length > 1
    ? {
      pointA: terrainProfile[0].elevationM,
      pointB: terrainProfile[terrainProfile.length - 1].elevationM
    }
    : null;
  const preciseDistance = surfaceDistance !== null
    ? getDistanceWithElevationInKm(surfaceDistance, endpointElevations)
    : null;
  const radioCalculations = preciseDistance !== null
    ? calculateRadioLink({
      distanceKm: preciseDistance,
      surfaceDistanceKm: surfaceDistance,
      profileA,
      profileB,
      terrainProfile,
      linkSettings
    })
    : null;
  const recommendations = useMemo(() => (
    buildRecommendations(radioCalculations, linkSettings)
  ), [radioCalculations, linkSettings]);
  const coverageLegend = useMemo(() => (
    coverageView === "capacity"
      ? [
        { color: "#60a5fa", label: "< 40 Mbps" },
        { color: "#22d3ee", label: "40-90 Mbps" },
        { color: "#22c55e", label: "90-170 Mbps" },
        { color: "#fde047", label: "170-250 Mbps" },
        { color: "#fb923c", label: "250-330 Mbps" },
        { color: "#ef4444", label: "> 330 Mbps" }
      ]
      : [
        { color: "#60a5fa", label: "< -5 dB" },
        { color: "#22d3ee", label: "-5 a 2 dB" },
        { color: "#22c55e", label: "2 a 10 dB" },
        { color: "#fde047", label: "10 a 18 dB" },
        { color: "#fb923c", label: "18 a 24 dB" },
        { color: "#ef4444", label: "> 24 dB" }
      ]
  ), [coverageView]);
  useEffect(() => {
    if (!pointA || !showRadioHeatmap) {
      if (!showRadioHeatmap) setHeatmapImages({});
      return;
    }

    const controller = new AbortController();
    let worker = null;

    async function buildHeatmapViaWorker() {
      try {
        // 1. Build radial grid and collect all sample coords
        const maxDist = clamp((preciseDistance ?? 15) * 1.3, 2, 40);
        const radialGrid = buildRadialGrid(pointA, maxDist);
        const allSamples = radialGrid.flatMap((ray) => ray.samples);

        // 2. Fetch elevations from MapTiler Terrain RGB (Local pixel decoding)
        const elevations = await fetchTerrainRgbElevations(allSamples, controller.signal);

        // 3. Send data to Web Worker for heavy computation
        worker = new HeatmapWorker();
        const workerPromise = new Promise((resolve, reject) => {
          worker.onmessage = (e) => {
            if (e.data.type === "error") reject(new Error(e.data.message));
            else resolve(e.data); // returns { imageUrl, mapCoordinates }
          };
          worker.onerror = (e) => reject(new Error(e.message));
          controller.signal.addEventListener("abort", () => {
            worker.terminate();
            reject(new DOMException("Aborted", "AbortError"));
          });
        });

        worker.postMessage({
          center: pointA,
          profileA,
          profileB,
          pointB,
          clients,
          linkSettings,
          maxDistanceKm: preciseDistance ?? 15,
          bearingSteps: HEATMAP_BEARING_STEPS,
          distanceSteps: HEATMAP_DISTANCE_STEPS,
          elevations,
          useFallback: false,
          explicitAzimuthDeg: selectedAp?.azimuthDeg ?? null,
          explicitBeamwidthDeg: selectedAp?.beamwidthDeg ?? null
        });

        const data = await workerPromise;
        setHeatmapImages(prev => ({ ...prev, [activeApId]: data }));
      } catch (error) {
        if (error.name === "AbortError") return;

        // Fallback: run worker without terrain data
        try {
          const fallbackWorker = new HeatmapWorker();
          const fallbackPromise = new Promise((resolve, reject) => {
            fallbackWorker.onmessage = (e) => {
              if (e.data.type === "error") reject(new Error(e.data.message));
              else resolve(e.data);
            };
            fallbackWorker.onerror = (e) => reject(new Error(e.message));
          });
          fallbackWorker.postMessage({
            center: pointA,
            profileA,
            profileB,
            pointB,
            clients,
            linkSettings,
            maxDistanceKm: preciseDistance ?? 15,
            bearingSteps: HEATMAP_BEARING_STEPS,
            distanceSteps: HEATMAP_DISTANCE_STEPS,
            elevations: null,
            useFallback: true,
            explicitAzimuthDeg: selectedAp?.azimuthDeg ?? null,
            explicitBeamwidthDeg: selectedAp?.beamwidthDeg ?? null
          });
          const data = await fallbackPromise;
          setHeatmapImages(prev => ({ ...prev, [activeApId]: data }));
          fallbackWorker.terminate();
        } catch {
          // Keep previous if failed
        }
      }
    }

    buildHeatmapViaWorker();

    return () => {
      controller.abort();
      if (worker) worker.terminate();
    };
  }, [
    pointA,
    showRadioHeatmap,
    preciseDistance,
    pointB,
    clients,
    profileA,
    profileB,
    linkSettings
  ]);

  useEffect(() => {
    if (!pointA || !pointB) {
      setTerrainProfile([]);
      setProfileStatus("idle");
      setProfileError("");
      return;
    }

    const controller = new AbortController();

    async function loadProfile() {
      setProfileStatus("loading");
      setProfileError("");

      try {
        const samples = buildPathSamples(pointA, pointB, PROFILE_SAMPLE_COUNT);
        const elevations = await fetchTerrainRgbElevations(samples, controller.signal);
        setTerrainProfile(samples.map((sample, index) => ({
          ...sample,
          elevationM: elevations[index]
        })));
        setProfileStatus("success");
      } catch (error) {
        if (error.name === "AbortError") {
          return;
        }

        setTerrainProfile([]);
        setProfileStatus("error");
        setProfileError("Profil topographique indisponible pour le moment.");
      }
    }

    loadProfile();

    return () => {
      controller.abort();
    };
  }, [pointA, pointB]);

  function resetLink() {
    setPointA(null);
    setPointB(null);
    setClients([]);
    setTerrainProfile([]);
    setProfileStatus("idle");
    setProfileError("");
  }

  function saveCurrentProject() {
    const nextProject = {
      id: crypto.randomUUID(),
      name: `Projet ${projects.length + 1}`,
      updatedAt: new Date().toISOString(),
      status: radioCalculations?.quality.label ?? "Brouillon",
      aps,
      activeApId,
      equipmentA,
      equipmentB,
      linkSettings,
      mapLayer
    };
    const nextProjects = [nextProject, ...projects];
    setProjects(nextProjects);
    localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(nextProjects));
  }

  const deleteProject = (id) => {
    const nextProjects = projects.filter(p => p.id !== id);
    setProjects(nextProjects);
    localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(nextProjects));
  };

  const renameProject = (id, newName) => {
    const nextProjects = projects.map(p => p.id === id ? { ...p, name: newName } : p);
    setProjects(nextProjects);
    localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(nextProjects));
  };

  const loadProject = (id) => {
    const proj = projects.find(p => p.id === id);
    if (!proj) return;

    if (proj.aps) {
      setAps(proj.aps);
      setActiveApId(proj.activeApId || proj.aps[0]?.id);
    } else if (proj.pointA) {
      // Pour les anciens projets compatibles
      setAps([{
        id: "ap-master-1",
        name: "AP Principal 1",
        mode: proj.clients && proj.clients.length > 0 ? "ptmp" : "ptp",
        position: proj.pointA,
        stations: proj.pointB ? [{ id: "site-b", name: "Site B", position: proj.pointB }, ...(proj.clients || [])] : [],
        azimuthDeg: null, beamwidthDeg: null
      }]);
      setActiveApId("ap-master-1");
    }

    setEquipmentA(proj.equipmentA || equipmentA);
    setEquipmentB(proj.equipmentB || equipmentB);
    if (proj.linkSettings) setLinkSettings(proj.linkSettings);
    if (proj.mapLayer) setMapLayer(proj.mapLayer);

    setActiveModule(null); // fermer tous les panneaux apres ouverture
  }

  function exportCsv() {
    const rows = buildReportRows({
      pointA,
      pointB,
      clients,
      profileA,
      profileB,
      linkSettings,
      radioCalculations
    });
    const csv = rows.map((row) => row.map(escapeCsv).join(";")).join("\n");
    downloadFile("omnifi-plus-rapport.csv", csv, "text/csv;charset=utf-8");
  }

  return (
    <div className="app-shell">
      <div className="map-panel">
        <MapLibrePlanningMap
          center={center}
          mapLayer={mapLayer}
          aps={aps}
          activeApId={activeApId}
          heatmapImages={showRadioHeatmap ? heatmapImages : {}}
          showRadioHeatmap={showRadioHeatmap}
          coverageView={coverageView}
          coverageLegend={coverageLegend}
          radioCalculations={radioCalculations}
          setAps={setAps}
          setActiveApId={setActiveApId}
          addApNode={addApNode}
          setNetworkMode={setNetworkMode}
        />

        {activeModule && (
          <div className="floating-inspector-panel">
            <div className="floating-panel-header">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <h2 style={{ margin: 0, fontSize: "16px", fontWeight: "700", textTransform: "uppercase" }}>
                  {getModuleTitle(activeModule)}
                </h2>
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                <button onClick={saveCurrentProject} className="panel-btn">Sauvegarder</button>
                {activeModule === "plan" && <button onClick={resetLink} className="panel-btn danger-button">Reinitialiser</button>}
                <button onClick={() => setActiveModule(null)} className="panel-btn close-btn">Reduire ▼</button>
              </div>
            </div>

            <div className="floating-panel-content">
              {activeModule === "plan" && (
                <PlanModule
                  pointA={pointA}
                  pointB={pointB}
                  clients={clients}
                  distanceKm={preciseDistance}
                  surfaceDistanceKm={surfaceDistance}
                  profileStatus={profileStatus}
                  profileError={profileError}
                  radioCalculations={radioCalculations}
                />
              )}

              {activeModule === "equipements" && (
                <EquipmentModule
                  equipmentA={equipmentA}
                  equipmentB={equipmentB}
                  profileA={profileA}
                  profileB={profileB}
                  setEquipmentA={setEquipmentA}
                  setEquipmentB={setEquipmentB}
                />
              )}

              {activeModule === "calculs" && (
                <CalculationsModule
                  settings={linkSettings}
                  setSettings={setLinkSettings}
                  calculations={radioCalculations}
                  recommendations={recommendations}
                  expertMode={expertMode}
                />
              )}

              {activeModule === "simulation" && (
                <SimulationModule
                  terrainProfile={terrainProfile}
                  profileStatus={profileStatus}
                  profileError={profileError}
                  calculations={radioCalculations}
                  pointA={pointA}
                  pointB={pointB}
                  clients={clients}
                  profileA={profileA}
                  profileB={profileB}
                  linkSettings={linkSettings}
                  activeApName={selectedAp?.name || "Antenne Principale"}
                />
              )}

              {activeModule === "rapports" && (
                <ReportsModule
                  calculations={radioCalculations}
                  recommendations={recommendations}
                  onPrint={() => window.print()}
                  onExportCsv={exportCsv}
                />
              )}

              {activeModule === "parametres" && (
                <SettingsModule
                  expertMode={expertMode}
                  setExpertMode={setExpertMode}
                />
              )}

              {activeModule === "projets" && (
                <ProjectsModule
                  projects={projects}
                  onSave={saveCurrentProject}
                  onLoad={loadProject}
                  onDelete={deleteProject}
                  onRename={renameProject}
                />
              )}
            </div>
          </div>
        )}

        {/* Top Header: logo only */}
        <div className="top-header">
          <OmnifiLogo />
        </div>

        {/* Floating left toolbar */}
        <div className="header-left-actions">
          <div className="segmented-control">
            {Object.entries(MAP_LAYERS).map(([id, layer]) => (
              <button
                key={id}
                className={mapLayer === id ? "active" : ""}
                onClick={() => setMapLayer(id)}
              >
                {layer.label}
              </button>
            ))}
          </div>
          <button
            className="toggle-button"
            onClick={() => { setNetworkMode("ptp"); addApNode("ptp"); }}
            style={{ display: "flex", alignItems: "center", gap: "6px" }}
          >
            <Share2 size={14} /> + PtP
          </button>
          <button
            className="toggle-button"
            onClick={() => { setNetworkMode("ptmp"); addApNode("ptmp"); }}
            style={{ display: "flex", alignItems: "center", gap: "6px" }}
          >
            <Wifi size={14} /> + PtMP
          </button>
        </div>

        {/* Floating right toolbar */}
        <div className="header-right-actions">
          <button
            className={showRadioHeatmap ? "toggle-button active" : "toggle-button"}
            onClick={() => setShowRadioHeatmap(!showRadioHeatmap)}
          >
            Heatmap
          </button>
          <div className="segmented-control">
            <button
              className={coverageView === "signal" ? "active" : ""}
              onClick={() => setCoverageView("signal")}
            >
              Signal
            </button>
            <button
              className={coverageView === "capacity" ? "active" : ""}
              onClick={() => setCoverageView("capacity")}
            >
              Capacite
            </button>
          </div>
          <div className="profile-menu">
            <div className="avatar">
              <User size={18} />
            </div>
            <div className="profile-info">
              <span className="profile-name">{currentUser.fullName}</span>
              <span className="profile-role">{currentUser.organization || "Utilisateur"}</span>
            </div>
            <button className="logout-button" onClick={onLogout} title="Se deconnecter">
              <LogOut size={15} />
            </button>
          </div>
        </div>

        <div className="bottom-dock">
          {[
            ["plan", "Plan", MapIcon],
            ["equipements", "Equipements", RadioTower],
            ["calculs", "Calculs", Calculator],
            ["simulation", "Simulation", AreaChart],
            ["rapports", "Rapports", FileText],
            ["parametres", "Parametres", Settings],
            ["projets", "Projets", Folder]
          ].map(([id, label, Icon]) => (
            <button
              key={id}
              className={activeModule === id ? "active" : ""}
              onClick={() => setActiveModule(activeModule === id ? null : id)}
              style={{ display: "flex", alignItems: "center", gap: "6px" }}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Toolbar({
  mapLayer,
  setMapLayer,
  networkMode,
  setNetworkMode,
  showRadioHeatmap,
  setShowRadioHeatmap,
  coverageView,
  setCoverageView,
  addApNode
}) {
  return (
    <div className="map-toolbar">
      <div className="segmented-control">
        {Object.entries(MAP_LAYERS).map(([id, layer]) => (
          <button
            key={id}
            className={mapLayer === id ? "active" : ""}
            onClick={() => setMapLayer(id)}
          >
            {layer.label}
          </button>
        ))}
      </div>

      <div style={{ display: "flex", gap: "8px" }}>
        <button
          className="toggle-button"
          onClick={() => { setNetworkMode("ptp"); addApNode("ptp"); }}
          style={{ display: "flex", alignItems: "center", gap: "6px" }}
        >
          <Share2 size={14} /> + Ajouter PtP
        </button>
        <button
          className="toggle-button"
          onClick={() => { setNetworkMode("ptmp"); addApNode("ptmp"); }}
          style={{ display: "flex", alignItems: "center", gap: "6px" }}
        >
          <Wifi size={14} /> + Ajouter PtMP
        </button>
      </div>

      <button
        className={showRadioHeatmap ? "toggle-button active" : "toggle-button"}
        onClick={() => setShowRadioHeatmap(!showRadioHeatmap)}
      >
        Heatmap
      </button>

      <div className="segmented-control">
        <button
          className={coverageView === "signal" ? "active" : ""}
          onClick={() => setCoverageView("signal")}
        >
          Signal
        </button>
        <button
          className={coverageView === "capacity" ? "active" : ""}
          onClick={() => setCoverageView("capacity")}
        >
          Capacite
        </button>
      </div>
    </div>
  );
}

function MapLibrePlanningMap({
  center,
  mapLayer,
  aps,
  activeApId,
  heatmapImages,
  showRadioHeatmap,
  coverageView,
  coverageLegend,
  radioCalculations,
  setAps,
  setActiveApId,
  addApNode,
  setNetworkMode
}) {
  const selectedAp = aps.find(a => a.id === activeApId) || aps[0];
  const networkMode = selectedAp?.mode;
  const pointA = selectedAp?.position;
  const pointB = selectedAp?.stations[0]?.position;
  const clients = selectedAp?.mode === "ptmp" ? selectedAp.stations.slice(1) : [];
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const sourceReadyRef = useRef(false);
  const previousMapLayerRef = useRef(mapLayer);

  const [apPopupVisible, setApPopupVisible] = useState(false);
  const [apPopupPos, setApPopupPos] = useState({ x: -999, y: -999 });

  const apsRef = useLatest(aps);
  const activeApIdRef = useLatest(activeApId);
  const radioCalculationsRef = useLatest(radioCalculations);
  const heatmapImagesRef = useLatest(heatmapImages);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) {
      return undefined;
    }

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: buildMapTilerStyleUrl(mapLayer),
      center: [center[1], center[0]],
      zoom: 10,
      pitch: MAP_LAYERS[mapLayer].terrain ? 55 : 0,
      bearing: MAP_LAYERS[mapLayer].terrain ? -18 : 0,
      attributionControl: false
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");

    map.on("click", (event) => {
      const latlng = {
        lat: event.lngLat.lat,
        lng: event.lngLat.lng
      };

      const currentApId = activeApIdRef.current;

      setAps((prev) => prev.map((ap) => {
        if (ap.id !== currentApId) return ap;

        if (!ap.position) {
          return { ...ap, position: latlng };
        }

        if (ap.mode === "ptmp") {
          return {
            ...ap,
            stations: [
              ...ap.stations,
              {
                id: crypto.randomUUID(),
                name: `Client ${ap.stations.length + 1}`,
                position: latlng
              }
            ]
          };
        }

        // PtP Mode
        const sts = [...ap.stations];
        if (sts.length === 0) {
          sts.push({ id: crypto.randomUUID(), name: "Site B", position: latlng });
        } else {
          sts[0] = { ...sts[0], position: latlng };
        }
        return { ...ap, stations: sts };
      }));
    });

    map.on("load", () => {
      addMapLibreSources(map, mapLayer);
      sourceReadyRef.current = true;
      // The update effect will handle the initial rendering now
    });

    mapRef.current = map;

    return () => {
      markersRef.current.forEach((m) => m.marker.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
      sourceReadyRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current) {
      return;
    }

    if (previousMapLayerRef.current === mapLayer) {
      return;
    }

    previousMapLayerRef.current = mapLayer;
    mapRef.current.setStyle(buildMapTilerStyleUrl(mapLayer));
    mapRef.current.easeTo({
      pitch: MAP_LAYERS[mapLayer].terrain ? 55 : 0,
      bearing: MAP_LAYERS[mapLayer].terrain ? -18 : 0,
      duration: 250
    });
    sourceReadyRef.current = false;
    mapRef.current.once("style.load", () => {
      if (!mapRef.current) {
        return;
      }

      addMapLibreSources(mapRef.current, mapLayer);
      sourceReadyRef.current = true;
      updateMapLibreData(mapRef.current, {
        aps,
        activeApId,
        heatmapImages,
        radioCalculations
      });
    });
  }, [mapLayer]);

  useEffect(() => {
    if (!mapRef.current || !apPopupVisible || !pointA) return;
    const updatePos = () => {
      const pos = mapRef.current.project([pointA.lng, pointA.lat]);
      setApPopupPos({ x: pos.x, y: pos.y });
    };
    updatePos();
    mapRef.current.on('move', updatePos);
    return () => mapRef.current.off('move', updatePos);
  }, [apPopupVisible, pointA]);

  useEffect(() => {
    if (!mapRef.current || !sourceReadyRef.current) {
      return;
    }

    updateMapLibreData(mapRef.current, {
      aps,
      activeApId,
      heatmapImages,
      radioCalculations
    });
    updateMapLibreMarkers(mapRef.current, markersRef, {
      aps, activeApId,
      onPointMoved: (id, lngLat, apId) => {
        setAps(prev => prev.map(ap => {
          if (ap.id === id) return { ...ap, position: lngLat };
          if (ap.id === apId) {
            return {
              ...ap,
              stations: ap.stations.map(st => st.id === id ? { ...st, position: lngLat } : st)
            };
          }
          return ap;
        }));
      },
      onApClick: (id) => {
        setActiveApId(id);
        setApPopupVisible(true);
      }
    });
  }, [aps, activeApId, heatmapImages, radioCalculations]);

  return (
    <div className="maplibre-shell">
      {!MAPTILER_KEY && (
        <div className="map-warning">
          Cle MapTiler absente. Ajoute VITE_MAPTILER_KEY dans .env.local.
        </div>
      )}
      {showRadioHeatmap && (
        <div className="coverage-legend">
          <div className="coverage-legend-title">
            Couverture: {coverageView === "capacity" ? "Capacite" : "Signal"}
          </div>
          <div className="coverage-legend-scale">
            {coverageLegend.map((item) => (
              <div key={item.label} className="coverage-legend-row">
                <span style={{ backgroundColor: item.color }} />
                <small>{item.label}</small>
              </div>
            ))}
          </div>
        </div>
      )}
      {pointA && pointB && radioCalculations && (
        <div className="link-float-card">
          <h4>Lien principal</h4>
          <div>
            <span>Distance</span>
            <strong>{formatDistance(getGeodesicDistanceInKm(pointA, pointB))}</strong>
          </div>
          <div>
            <span>Marge</span>
            <strong>{formatDb(radioCalculations.worstMarginDb)}</strong>
          </div>
          <div>
            <span>Capacite estimee</span>
            <strong>{formatCapacityMbps(
              estimateLinkCapacityMbps(
                radioCalculations.worstSnrDb,
                radioCalculations.channelWidthMhz
              )
            )}</strong>
          </div>
          <div>
            <span>Qualite</span>
            <strong>{radioCalculations.quality.label}</strong>
          </div>
        </div>
      )}

      {apPopupVisible && pointA && (
        <ApDetailsPopup
          ap={{ ...selectedAp, name: selectedAp?.name || "Antenne Principale", position: pointA, screenX: apPopupPos.x, screenY: apPopupPos.y }}
          stations={
            selectedAp?.stations.map((st, i) => {
              const isActiveAp = selectedAp.id === activeApId;
              const hasCalc = isActiveAp && radioCalculations?.quality;
              return {
                name: st.name || `Station ${i + 1}`,
                distance: st.position ? formatDistance(getGeodesicDistanceInKm(pointA, st.position)) : "- km",
                status: hasCalc ? radioCalculations.quality.label : "Inconnu",
                statusColor: hasCalc ? getLevelHexColor(radioCalculations.quality.level) : "#94a3b8",
                equipmentName: selectedAp.mode === "ptp" ? "Équipement PtP" : "CPE Station"
              };
            }) || []
          }
          onUpdateAp={(updates) => {
            setAps((prev) => prev.map((a) => (a.id === activeApId ? { ...a, ...updates } : a)));
          }}
          onClose={() => setApPopupVisible(false)}
          onDelete={() => {
            setAps(prev => prev.filter(a => a.id !== activeApId));
            setApPopupVisible(false);
          }}
          onAddAp={() => { addApNode("ptp", pointA); setApPopupVisible(false); }}
          onAddPtp={() => { addApNode("ptp"); setApPopupVisible(false); }}
          onAddStation={() => { setNetworkMode("ptmp"); setApPopupVisible(false); }}
        />
      )}

      <div ref={mapContainerRef} className="planning-map maplibre-map" />
    </div>
  );
}

function useLatest(value) {
  const ref = useRef(value);

  useEffect(() => {
    ref.current = value;
  }, [value]);

  return ref;
}

function buildMapTilerStyleUrl(mapLayer) {
  const layer = MAP_LAYERS[mapLayer] ?? MAP_LAYERS.maptilerOutdoor;
  const key = MAPTILER_KEY || "missing-key";

  return `${layer.styleUrl}?key=${key}`;
}

function addMapLibreSources(map, mapLayer) {
  if (MAPTILER_KEY && MAP_LAYERS[mapLayer].terrain && !map.getSource("maptiler-dem")) {
    map.addSource("maptiler-dem", {
      type: "raster-dem",
      url: `https://api.maptiler.com/tiles/terrain-rgb-v2/tiles.json?key=${MAPTILER_KEY}`,
      tileSize: 256
    });
    map.setTerrain({
      source: "maptiler-dem",
      exaggeration: 1.15
    });
  }

  if (!map.getSource("link-lines")) {
    map.addSource("link-lines", {
      type: "geojson",
      data: emptyFeatureCollection()
    });
    map.addLayer({
      id: "link-lines-layer",
      type: "line",
      source: "link-lines",
      paint: {
        "line-color": ["get", "color"],
        "line-width": ["get", "width"],
        "line-dasharray": [2, 1.4]
      }
    });
  }

  // Heatmap source dynamic generation was moved to updateMapLibreData
}

function updateMapLibreData(map, {
  aps,
  activeApId,
  heatmapImages,
  radioCalculations
}) {
  const lineSource = map.getSource("link-lines");

  if (lineSource) {
    lineSource.setData(buildLinkLinesGeoJson({ aps, activeApId, radioCalculations }));
  }

  if (!map.style || !map.getStyle()) return;

  const currentLayers = map.getStyle().layers.filter(l => l.id.startsWith("heatmap-raster-layer-"));
  const currentApIds = currentLayers.map(l => l.id.replace("heatmap-raster-layer-", ""));

  if (heatmapImages) {
    Object.entries(heatmapImages).forEach(([apId, data]) => {
      const apExists = aps.some(a => a.id === apId);
      if (!apExists || !data || !data.imageUrl || !data.mapCoordinates) return;

      const sourceId = `heatmap-image-${apId}`;
      const layerId = `heatmap-raster-layer-${apId}`;

      const source = map.getSource(sourceId);
      if (!source) {
        map.addSource(sourceId, {
          type: "image",
          url: data.imageUrl,
          coordinates: data.mapCoordinates
        });
        map.addLayer({
          id: layerId,
          type: "raster",
          source: sourceId,
          paint: {
            "raster-opacity": 0.85,
            "raster-fade-duration": 300
          }
        });
      } else {
        source.updateImage({
          url: data.imageUrl,
          coordinates: data.mapCoordinates
        });
      }
    });
  }

  currentApIds.forEach(apId => {
    const apExists = aps.some(a => a.id === apId);
    if (!heatmapImages || !heatmapImages[apId] || !apExists) {
      if (map.getLayer(`heatmap-raster-layer-${apId}`)) map.removeLayer(`heatmap-raster-layer-${apId}`);
      if (map.getSource(`heatmap-image-${apId}`)) map.removeSource(`heatmap-image-${apId}`);
    }
  });
}

function updateMapLibreMarkers(map, markersRef, { aps, activeApId, onPointMoved, onApClick }) {
  const TOWER_THRESHOLD = 0.0001; // ~11 meters

  // Group APs by proximity to detect towers (pylônes)
  const towerGroups = [];
  aps.forEach((ap) => {
    if (!ap.position) return;
    const existing = towerGroups.find(g =>
      Math.abs(g.position.lat - ap.position.lat) < TOWER_THRESHOLD &&
      Math.abs(g.position.lng - ap.position.lng) < TOWER_THRESHOLD
    );
    if (existing) {
      existing.apIds.push(ap.id);
      existing.names.push(ap.name);
    } else {
      towerGroups.push({
        position: ap.position,
        apIds: [ap.id],
        names: [ap.name]
      });
    }
  });

  const items = [];

  aps.forEach((ap, apIndex) => {
    if (ap.position) {
      const tower = towerGroups.find(g => g.apIds.includes(ap.id));
      const isTower = tower && tower.apIds.length > 1;
      const isFirstInTower = isTower && tower.apIds[0] === ap.id;
      const towerCount = tower ? tower.apIds.length : 1;

      // For towers, only render the first AP as the visible marker
      if (!isTower || isFirstInTower) {
        items.push({
          id: ap.id,
          label: isTower ? `🗼${towerCount}` : `AP${apIndex + 1}`,
          position: ap.position,
          className: (ap.id === activeApId ? "marker-a active" : "marker-a") + (isTower ? " marker-tower" : ""),
          isAp: true,
          towerApIds: isTower ? tower.apIds : null
        });
      }
    }
    ap.stations.forEach((st, stIndex) => {
      if (st.position) {
        items.push({
          id: st.id,
          apId: ap.id,
          label: ap.mode === "ptp" ? `B${apIndex + 1}` : `S${stIndex + 1}`,
          position: st.position,
          className: ap.id === activeApId ? "marker-b active" : "marker-client",
          isAp: false
        });
      }
    });
  });

  const newMarkersMap = {};

  items.forEach((item) => {
    let existing = markersRef.current.find(m => m.itemId === item.id);

    const popupHtml = `
      <div style="color: #0f172a; padding: 2px;">
        <strong style="display:block;margin-bottom:4px">Point ${item.label}</strong>
        <span style="font-size:0.85em;color:#475569">Lat: ${item.position.lat.toFixed(5)}</span><br/>
        <span style="font-size:0.85em;color:#475569">Lng: ${item.position.lng.toFixed(5)}</span><br/>
        <i style="font-size:0.8em;color:#94a3b8;margin-top:4px;display:block">(Glisser pour deplacer)</i>
      </div>
    `;

    if (existing) {
      existing.marker.setLngLat([item.position.lng, item.position.lat]);
      if (!item.isAp) {
        existing.marker.getPopup().setHTML(popupHtml);
      }
      newMarkersMap[item.id] = existing;
    } else {
      const element = document.createElement("div");
      element.className = `maplibre-marker ${item.className}`;
      element.textContent = item.label;
      element.style.cursor = "grab";

      if (item.isAp && onApClick) {
        element.addEventListener('click', (e) => {
          e.stopPropagation();
          onApClick(item.id);
        });
      }

      const marker = new maplibregl.Marker({ element, draggable: true })
        .setLngLat([item.position.lng, item.position.lat])
        .addTo(map);

      if (!item.isAp) {
        const popup = new maplibregl.Popup({ offset: 25, closeButton: false }).setHTML(popupHtml);
        marker.setPopup(popup);
      }

      marker.on('dragend', () => {
        const lngLat = marker.getLngLat();
        onPointMoved(item.id, { lat: lngLat.lat, lng: lngLat.lng }, item.apId);
      });

      marker.on('dragstart', () => {
        if (!item.isAp) marker.togglePopup();
      });

      newMarkersMap[item.id] = { marker, itemId: item.id };
    }
  });

  // Remove markers that are no longer needed
  markersRef.current.forEach(m => {
    if (!newMarkersMap[m.itemId]) m.marker.remove();
  });

  markersRef.current = Object.values(newMarkersMap);
}

function getLevelHexColor(level) {
  switch (level) {
    case "excellent": return "#22c55e"; // Green
    case "good": return "#84cc16";      // Light green/yellow
    case "fair": return "#eab308";      // Orange
    case "weak": return "#f97316";      // Deep orange
    case "bad": return "#ef4444";       // Red
    default: return "#60a5fa";          // Blue 
  }
}

function buildLinkLinesGeoJson({ aps, activeApId, radioCalculations }) {
  const features = [];

  aps.forEach(ap => {
    if (!ap.position) return;

    // Default color for inactive networks
    let linkColor = ap.id === activeApId && radioCalculations?.quality ? getLevelHexColor(radioCalculations.quality.level) : "#94a3b8";

    ap.stations.forEach(st => {
      if (!st.position) return;
      features.push({
        type: "Feature",
        properties: {
          color: linkColor,
          width: ap.id === activeApId ? 3 : 2
        },
        geometry: {
          type: "LineString",
          coordinates: [
            [ap.position.lng, ap.position.lat],
            [st.position.lng, st.position.lat]
          ]
        }
      });
    });
  });

  return {
    type: "FeatureCollection",
    features
  };
}

// GeonJSON builder removed.

function emptyFeatureCollection() {
  return {
    type: "FeatureCollection",
    features: []
  };
}

function PlanModule({
  pointA,
  pointB,
  clients,
  distanceKm,
  surfaceDistanceKm,
  profileStatus,
  profileError,
  radioCalculations
}) {
  return (
    <div className="module-stack">
      <Panel title="Configuration du lien">
        <MetricGrid>
          <Metric label="Site A" value={pointA ? formatLatLng(pointA) : "A placer"} />
          <Metric label="Site B" value={pointB ? formatLatLng(pointB) : "A placer"} />
          <Metric label="Clients PtMP" value={clients.length} />
          <Metric label="Profil terrain" value={getProfileStatusLabel(profileStatus, profileError)} />
        </MetricGrid>
      </Panel>

      <Panel title="Resume du lien">
        <MetricGrid>
          <Metric label="Distance 3D" value={distanceKm ? formatDistance(distanceKm) : "-"} />
          <Metric label="Distance au sol" value={surfaceDistanceKm ? formatDistance(surfaceDistanceKm) : "-"} />
          <Metric label="FSPL" value={radioCalculations ? formatDb(radioCalculations.fsplDb) : "-"} />
          <Metric label="Statut" value={radioCalculations ? radioCalculations.quality.label : "-"} />
        </MetricGrid>
      </Panel>
    </div>
  );
}

function EquipmentModule({
  equipmentA,
  equipmentB,
  profileA,
  profileB,
  setEquipmentA,
  setEquipmentB
}) {
  return (
    <div className="module-stack">
      <Panel title="Selection des equipements">
        <EquipmentSelector
          label="Site A"
          equipment={equipmentA}
          profile={profileA}
          onChange={setEquipmentA}
        />
        <EquipmentSelector
          label="Site B"
          equipment={equipmentB}
          profile={profileB}
          onChange={setEquipmentB}
        />
      </Panel>

      <Panel title="Catalogue multi-marques">
        <div className="catalog-table">
          {[...EQUIPMENT_CATALOG.antennas, ...EQUIPMENT_CATALOG.radios].map((item) => (
            <div key={item.id}>
              <span>{item.brand}</span>
              <strong>{item.name}</strong>
              <small>{item.frequencyMhz ? `${item.frequencyMhz} MHz` : `${item.gainDbi} dBi`}</small>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function CalculationsModule({
  settings,
  setSettings,
  calculations,
  recommendations,
  expertMode
}) {
  return (
    <div className="module-stack">
      <LinkSettings settings={settings} onChange={setSettings} />

      {calculations ? (
        <RadioCalculations calculations={calculations} />
      ) : (
        <Panel title="Calculs radio">
          <p className="muted">Place le Site A et le Site B pour lancer les calculs.</p>
        </Panel>
      )}

      <Recommendations recommendations={recommendations} />
    </div>
  );
}

function SimulationModule({ terrainProfile, profileStatus, profileError, calculations, pointA, pointB, clients, profileA, profileB, linkSettings, activeApName }) {
  const [clientProfiles, setClientProfiles] = useState([]);
  const [selectedViewId, setSelectedViewId] = useState("main");

  useEffect(() => {
    // Reset view if clients change and current selected isn't main and doesn't exist
    if (selectedViewId !== "main" && (!clients || clients.length <= parseInt(selectedViewId))) {
      setSelectedViewId("main");
    }

    if (!pointA || !clients || clients.length === 0) {
      setClientProfiles([]);
      return;
    }
    const controller = new AbortController();
    async function loadClientProfiles() {
      try {
        const profiles = [];
        for (let i = 0; i < clients.length; i++) {
          const client = clients[i];
          const samples = buildPathSamples(pointA, client.position, PROFILE_SAMPLE_COUNT);
          const elevations = await fetchTerrainRgbElevations(samples, controller.signal);
          const data = samples.map((s, idx) => ({ ...s, elevationM: elevations[idx] }));

          const surfaceDistance = getGeodesicDistanceInKm(pointA, client.position);
          const preciseDistance = getDistanceWithElevationInKm(surfaceDistance, { pointA: elevations[0], pointB: elevations[elevations.length - 1] });
          const clientCalc = calculateRadioLink({
            distanceKm: preciseDistance,
            surfaceDistanceKm: surfaceDistance,
            profileA,
            profileB,
            terrainProfile: data,
            linkSettings
          });

          profiles.push({
            id: i,
            label: `Lien : ${activeApName} -> ${client.name || `Station ${i + 2}`}`,
            data,
            calculations: clientCalc
          });
        }
        setClientProfiles(profiles);
      } catch (err) {
        if (err.name !== "AbortError") console.warn("Client profile fetch error", err);
      }
    }
    loadClientProfiles();
    return () => controller.abort();
  }, [pointA, clients, selectedViewId]);

  const isMainView = selectedViewId === "main";
  const selectedClientProfile = clientProfiles.find(cp => cp.id.toString() === selectedViewId);

  return (
    <div className="module-stack" style={{ display: "flex", flexDirection: "column" }}>
      {(!terrainProfile || terrainProfile.length === 0) && (
        <div style={{ textAlign: "center", padding: "40px", color: "#64748b", background: "#f8fafc", borderRadius: "8px", border: "1px dashed #cbd5e1" }}>
          <h3 style={{ color: "#0f172a", marginTop: 0 }}>Aucun profil topographique actif</h3>
          <p style={{ margin: 0 }}>Allez dans l'onglet <strong>Plan</strong> et cliquez sur <em>"Mettre a jour le profil"</em> pour generer la topographie de la zone de Fresnel, ou deplacez vos points.</p>
        </div>
      )}

      {terrainProfile && terrainProfile.length > 0 && (
        <div style={{ paddingBottom: "16px", borderBottom: "1px solid #e2e8f0", marginBottom: "8px" }}>
          <label style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "14px", fontWeight: "600", color: "#0f172a" }}>
            Afficher le profil pour :
            <select
              value={selectedViewId}
              onChange={(e) => setSelectedViewId(e.target.value)}
              style={{ fontWeight: "700" }}
            >
              <option value="main">Lien Principal : {activeApName} -&gt; {pointB?.name || "Site B"}</option>
              {clientProfiles.map(cp => (
                <option key={cp.id} value={cp.id.toString()}>
                  {cp.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {profileStatus === "loading" && <p className="muted">Chargement du profil...</p>}
      {profileStatus === "error" && <p className="warning-text">{profileError}</p>}

      {isMainView && terrainProfile.length > 0 && (
        <>
          <SimulationLinkCard
            title={`PROFIL TOPOGRAPHIQUE (${activeApName} -> ${pointB?.name || "Site B"})`}
            terrainProfile={terrainProfile}
            calculations={calculations}
          />
          {calculations && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginTop: "12px" }}>
              <Panel title="Optimisation des hauteurs">
                <MetricGrid>
                  <Metric label="Rayon max" value={formatMeters(calculations.fresnel.radiusMidpointM)} />
                  <Metric label="Obstacles terrain" value={calculations.fresnel.obstructionCount} />
                  <Metric label="Option conseillee" value={calculations.fresnel.heightOptimization.recommended} />
                  <Metric label="Ajouter sur A/B" value={`${formatMeters(calculations.fresnel.heightOptimization.addBalanced)} chacun`} />
                </MetricGrid>
              </Panel>

              {calculations.fresnel.criticalObstacles.length > 0 && (
                <Panel title="Obstacles critiques">
                  <div className="obstacle-list" style={{ gridTemplateColumns: "1fr 1fr" }}>
                    {calculations.fresnel.criticalObstacles.map((obstacle) => (
                      <div key={obstacle.index}>
                        <strong>{obstacle.distanceKm.toFixed(2)} km</strong>
                        <span>(Deficit: {formatMeters(obstacle.fresnelLowerM - obstacle.terrainM)})</span>
                      </div>
                    ))}
                  </div>
                </Panel>
              )}
            </div>
          )}
        </>
      )}

      {!isMainView && selectedClientProfile && (
        <SimulationLinkCard
          title={`PROFIL TOPOGRAPHIQUE (${selectedClientProfile.label.split(': ')[1]})`}
          terrainProfile={selectedClientProfile.data}
          calculations={selectedClientProfile.calculations}
        />
      )}
    </div>
  );
}

function ClearanceGauge({ percentage }) {
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const pct = Math.max(0, percentage);
  const strokeDashoffset = Math.max(0, circumference - (pct / 100) * circumference);
  const color = percentage >= 60 ? "#22c55e" : percentage > 0 ? "#f59e0b" : "#ef4444";

  return (
    <div className="clearance-gauge-container" style={{ display: "flex", gap: "1.5rem", alignItems: "center" }}>
      <svg width="100" height="100" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="#1e293b" strokeWidth="8" />
        <circle
          cx="50" cy="50" r={radius}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          transform="rotate(-90 50 50)"
        />
        <text x="50" y="47" textAnchor="middle" dy=".3em" fill="#f8fafc" fontSize="22" fontWeight="bold">
          {percentage.toFixed(0)}%
        </text>
        <text x="50" y="65" textAnchor="middle" fill={color} fontSize="11" fontWeight="bold">
          {percentage >= 60 ? "Dégagé" : percentage > 0 ? "Limité" : "Obstrué"}
        </text>
      </svg>
      <div className="clearance-legend" style={{ display: "flex", flexDirection: "column", gap: "0.5rem", fontSize: "0.85rem", color: "#cbd5e1" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}><span style={{ width: 10, height: 10, borderRadius: "50%", background: "#22c55e", display: "inline-block" }}></span> Dégagé (≥ 60%)</div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}><span style={{ width: 10, height: 10, borderRadius: "50%", background: "#f59e0b", display: "inline-block" }}></span> Partiellement dégagé</div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}><span style={{ width: 10, height: 10, borderRadius: "50%", background: "#ef4444", display: "inline-block" }}></span> Obstrué (&lt; 60%)</div>
      </div>
    </div>
  );
}

function SimulationLinkCard({ title, terrainProfile, calculations }) {
  if (!terrainProfile || terrainProfile.length === 0) return null;

  return (
    <div className="simulation-link-card panel-card" style={{ padding: 0, overflow: "hidden", border: "1px solid #e2e8f0" }}>
      <div style={{ padding: "12px 16px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
        <h3 style={{ margin: 0, fontSize: "1rem", color: "#0f172a", textTransform: "uppercase" }}>{title}</h3>
      </div>

      <div style={{ background: "#ffffff", position: "relative" }}>
        <ProfileChart
          terrainProfile={terrainProfile}
          fresnelProfile={calculations ? calculations.fresnel.profile : null}
        />
        <div style={{ display: "flex", justifyContent: "center", gap: "2rem", padding: "8px", backgroundColor: "#f1f5f9", fontSize: "0.80rem", borderTop: "1px solid #e2e8f0", color: "#475569" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}><span style={{ width: 14, height: 2, background: "#22c55e", display: "inline-block" }}></span> Terrain</div>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}><span style={{ width: 14, height: 2, borderBottom: "2px dashed #3b82f6", display: "inline-block" }}></span> Ligne de vue</div>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}><span style={{ width: 14, height: 2, borderBottom: "2px dotted #f97316", display: "inline-block" }}></span> 1ere zone de Fresnel</div>
        </div>
      </div>

      {calculations && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1px", background: "#e2e8f0" }}>
          <div style={{ background: "#ffffff", padding: "16px" }}>
            <h4 style={{ marginTop: 0, marginBottom: "16px", fontSize: "0.85rem", color: "#64748b", textTransform: "uppercase" }}>Zone de Fresnel (1ere zone)</h4>
            <MetricGrid>
              <Metric label="Rayon au milieu" value={formatMeters(calculations.fresnel.radiusMidpointM)} />
              <Metric label="Degagement minimal" value={formatMeters(calculations.fresnel.worstClearanceM)} />
              <Metric label="Degagement (%)" value={`${calculations.fresnel.clearancePercent.toFixed(1)} %`} />
              <Metric label="Statut" value={<span className={`quality-${calculations.fresnel.clearancePercent >= 60 ? "excellent" : "bad"}`}>{calculations.fresnel.clearancePercent >= 60 ? "Degage" : "Obstrue"}</span>} />
            </MetricGrid>
          </div>
          <div style={{ background: "#ffffff", padding: "16px" }}>
            <h4 style={{ marginTop: 0, marginBottom: "16px", fontSize: "0.85rem", color: "#64748b", textTransform: "uppercase" }}>Degagement le long du trajet</h4>
            <ClearanceGauge percentage={calculations.fresnel.clearancePercent} />
          </div>
        </div>
      )}
    </div>
  );
}

function ReportsModule({ calculations, recommendations, onPrint, onExportCsv }) {
  return (
    <div className="module-stack">
      <Panel title="Apercu du rapport">
        <div className="report-preview">
          <h3>Rapport de planification du lien</h3>
          <p>Resume technique, budget radio, profil Fresnel, recommandations et catalogue.</p>
          <MetricGrid>
            <Metric label="Etat du lien" value={calculations ? calculations.quality.label : "-"} />
            <Metric label="Marge" value={calculations ? formatDb(calculations.worstMarginDb) : "-"} />
            <Metric label="Disponibilite" value={calculations ? `${calculations.availabilityPercent.toFixed(2)} %` : "-"} />
            <Metric label="Actions" value={recommendations.length} />
          </MetricGrid>
        </div>
      </Panel>

      <div className="report-actions">
        <button onClick={onPrint}>Imprimer / PDF</button>
        <button onClick={onExportCsv}>Exporter Excel CSV</button>
      </div>
    </div>
  );
}

function SettingsModule({
  expertMode,
  setExpertMode
}) {
  return (
    <div className="module-stack">
      <Panel title="Parametres Globaux et de Simulation">
        <label className="setting-row" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 0", borderBottom: "1px solid #e2e8f0" }}>
          <span>Mode Expert (Afficher les formules des calculs RF)</span>
          <input
            type="checkbox"
            checked={expertMode}
            onChange={(event) => setExpertMode(event.target.checked)}
            style={{ width: "18px", height: "18px", cursor: "pointer" }}
          />
        </label>

        <label className="setting-row" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 0", borderBottom: "1px solid #e2e8f0" }}>
          <span>Theme de l'Interface UI</span>
          <select style={{ padding: "4px 8px", borderRadius: "6px", border: "1px solid #cbd5e1" }}>
            <option value="light">Clair (Omnifi-plus Neumorphic)</option>
            <option value="dark" disabled>Sombre (Bientot disponible)</option>
          </select>
        </label>
      </Panel>

      <Panel title="Localisation et Formats par defaut">
        <MetricGrid>
          <Metric label="Langue de l'interface" value="Francais" />
          <Metric label="Systeme de coordonnees (CRS)" value="WGS84 EPSG:4326" />
          <Metric label="Unites standard" value="Metrique (km, m)" />
          <Metric label="Region par defaut (Frequences)" value="Afrique / ROW" />
        </MetricGrid>
      </Panel>

      <Panel title="API et Fournisseurs Web (MapTiler)">
        <p className="muted" style={{ fontSize: "12px", marginBottom: "12px", lineHeight: "1.4" }}>
          Vous utilisez actuellement les cartes hybrides et topographiques fournies par MapTiler Cloud pour le rendu des zones de Fresnel RGB.
        </p>
        <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <span>MapTiler API Access Key</span>
          <input type="password" value="************************" readOnly style={{ padding: "8px", borderRadius: "4px", border: "1px solid #cbd5e1", background: "#f1f5f9", outline: "none", color: "#64748b" }} />
        </label>
      </Panel>
    </div>
  );
}

function ProjectsModule({ projects, onSave, onLoad, onDelete, onRename }) {
  return (
    <div className="module-stack" style={{ gridTemplateColumns: "1fr" }}>
      <div className="report-actions" style={{ marginBottom: "10px" }}>
        <button onClick={onSave} style={{ background: "#2563eb", color: "#fff", padding: "10px", width: "100%", borderRadius: "8px", fontWeight: "bold", border: "none", cursor: "pointer", transition: "0.2s" }} onMouseOver={e => e.target.style.opacity = 0.9} onMouseOut={e => e.target.style.opacity = 1}>+ Sauvegarder la session active en tant que nouveau projet</button>
      </div>

      <Panel title="Mes Projets Existant">
        <div className="project-list" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          {projects.length === 0 && <p className="muted">Aucun projet sauvegarde actuellement.</p>}
          {projects.map((project) => (
            <div key={project.id} style={{ display: "flex", flexDirection: "column", gap: "8px", background: "#f8fafc", padding: "12px", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <input
                  type="text"
                  value={project.name}
                  onChange={(e) => onRename(project.id, e.target.value)}
                  style={{ fontWeight: "800", fontSize: "14px", background: "transparent", border: "none", borderBottom: project.name ? "1px dashed transparent" : "1px dashed #cbd5e1", outline: "none", flex: 1, paddingBottom: "2px", color: "#0f172a" }}
                  onFocus={e => e.target.style.borderBottomColor = "#cbd5e1"}
                  onBlur={e => e.target.style.borderBottomColor = "transparent"}
                  placeholder="Nom du projet"
                />
                <span style={{ fontSize: "11px", color: "#64748b", marginLeft: "10px" }}>{new Date(project.updatedAt).toLocaleDateString()} a {new Date(project.updatedAt).toLocaleTimeString()}</span>
              </div>
              <div style={{ fontSize: "12px", color: "#475569", fontWeight: "600" }}>Statut ou pire marge radio: <span style={{ color: "#2563eb" }}>{project.status}</span></div>
              <div style={{ display: "flex", gap: "8px", marginTop: "4px" }}>
                <button onClick={() => onLoad(project.id)} className="panel-btn" style={{ flex: 1, borderColor: "#2563eb", color: "#2563eb" }}>Ouvrir le projet</button>
                <button onClick={() => onDelete(project.id)} className="panel-btn" style={{ borderColor: "#ef4444", color: "#ef4444", flex: "0 0 auto" }}>Supprimer</button>
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function EquipmentSelector({ label, equipment, profile, onChange }) {
  const usesCustomValues =
    equipment.antennaId === CUSTOM_EQUIPMENT_ID ||
    equipment.radioId === CUSTOM_EQUIPMENT_ID;

  function updateEquipment(field, value) {
    onChange({
      ...equipment,
      [field]: value
    });
  }

  function updateCustom(field, value) {
    const numericFields = [
      "frequencyMhz",
      "transmitPowerDbm",
      "antennaGainDbi",
      "beamwidthDeg",
      "receiverSensitivityDbm",
      "channelWidthMhz"
    ];
    const nextValue = numericFields.includes(field) ? Number(value) : value;

    onChange({
      ...equipment,
      custom: {
        ...equipment.custom,
        [field]: nextValue
      }
    });
  }

  return (
    <section className="equipment-card">
      <div className="equipment-card-header">
        <h3>{label}</h3>
        {usesCustomValues && <span>Personnalise</span>}
      </div>

      <label>
        Antenne
        <select
          value={equipment.antennaId}
          onChange={(event) => updateEquipment("antennaId", event.target.value)}
        >
          {EQUIPMENT_CATALOG.antennas.map((antenna) => (
            <option key={antenna.id} value={antenna.id}>
              {antenna.brand} - {antenna.name}
            </option>
          ))}
          <option value={CUSTOM_EQUIPMENT_ID}>Equipement personnalise</option>
        </select>
      </label>

      <label>
        Radio
        <select
          value={equipment.radioId}
          onChange={(event) => updateEquipment("radioId", event.target.value)}
        >
          {EQUIPMENT_CATALOG.radios.map((radio) => (
            <option key={radio.id} value={radio.id}>
              {radio.brand} - {radio.name}
            </option>
          ))}
          <option value={CUSTOM_EQUIPMENT_ID}>Equipement personnalise</option>
        </select>
      </label>

      <dl className="technical-params">
        <div><dt>Type antenne</dt><dd>{profile.antennaType}</dd></div>
        <div><dt>Frequence</dt><dd>{profile.frequencyMhz} MHz</dd></div>
        <div><dt>Puissance emission</dt><dd>{profile.transmitPowerDbm} dBm</dd></div>
        <div><dt>EIRP</dt><dd>{formatDbm(profile.transmitPowerDbm + profile.antennaGainDbi)}</dd></div>
        <div><dt>Gain antenne</dt><dd>{profile.antennaGainDbi} dBi</dd></div>
        <div><dt>Beamwidth</dt><dd>{profile.beamwidthDeg} deg</dd></div>
        <div><dt>Sensibilite</dt><dd>{profile.receiverSensitivityDbm} dBm</dd></div>
        <div><dt>Largeur canal</dt><dd>{profile.channelWidthMhz} MHz</dd></div>
        <div><dt>Polarisation</dt><dd>{profile.polarization}</dd></div>
      </dl>

      {usesCustomValues && (
        <div className="custom-equipment-form">
          <label>
            Nom equipement
            <input
              type="text"
              value={equipment.custom.equipmentName}
              onChange={(event) => updateCustom("equipmentName", event.target.value)}
            />
          </label>

          <div className="custom-grid">
            <label>Frequence MHz<input type="number" value={equipment.custom.frequencyMhz} onChange={(event) => updateCustom("frequencyMhz", event.target.value)} /></label>
            <label>Puissance dBm<input type="number" value={equipment.custom.transmitPowerDbm} onChange={(event) => updateCustom("transmitPowerDbm", event.target.value)} /></label>
            <label>
              Type antenne
              <select value={equipment.custom.antennaType} onChange={(event) => updateCustom("antennaType", event.target.value)}>
                <option>Omnidirectionnelle</option>
                <option>Sectorielle</option>
                <option>Directionnelle</option>
                <option>Parabolique</option>
                <option>Parabolique integree</option>
                <option>Yagi</option>
                <option>Panneau</option>
              </select>
            </label>
            <label>Gain dBi<input type="number" value={equipment.custom.antennaGainDbi} onChange={(event) => updateCustom("antennaGainDbi", event.target.value)} /></label>
            <label>Beamwidth deg<input type="number" min="0" max="360" step="0.1" value={equipment.custom.beamwidthDeg} onChange={(event) => updateCustom("beamwidthDeg", event.target.value)} /></label>
            <label>Sensibilite dBm<input type="number" value={equipment.custom.receiverSensitivityDbm} onChange={(event) => updateCustom("receiverSensitivityDbm", event.target.value)} /></label>
            <label>Canal MHz<input type="number" value={equipment.custom.channelWidthMhz} onChange={(event) => updateCustom("channelWidthMhz", event.target.value)} /></label>
            <label>
              Polarisation
              <select value={equipment.custom.polarization} onChange={(event) => updateCustom("polarization", event.target.value)}>
                <option>Verticale</option>
                <option>Horizontale</option>
                <option>Dual linear</option>
                <option>Dual slant</option>
                <option>Circulaire</option>
              </select>
            </label>
          </div>
        </div>
      )}
    </section>
  );
}

function LinkSettings({ settings, onChange }) {
  function updateSetting(field, value) {
    onChange({
      ...settings,
      [field]: Number(value)
    });
  }

  return (
    <Panel title="Parametres radio et environnement">
      <div className="link-settings-grid">
        <label>Hauteur antenne A m<input type="number" min="0" step="0.1" value={settings.antennaHeightA} onChange={(event) => updateSetting("antennaHeightA", event.target.value)} /></label>
        <label>Hauteur antenne B m<input type="number" min="0" step="0.1" value={settings.antennaHeightB} onChange={(event) => updateSetting("antennaHeightB", event.target.value)} /></label>
        <label>Pertes systeme dB<input type="number" min="0" step="0.1" value={settings.systemLossDb} onChange={(event) => updateSetting("systemLossDb", event.target.value)} /></label>
        <label>Bruit/interference dBm<input type="number" step="1" value={settings.noiseFloorDbm} onChange={(event) => updateSetting("noiseFloorDbm", event.target.value)} /></label>
        <label>Facteur de bruit Rx dB<input type="number" min="0" step="0.1" value={settings.receiverNoiseFigureDb} onChange={(event) => updateSetting("receiverNoiseFigureDb", event.target.value)} /></label>
        <label>Facteur k terrestre<input type="number" min="0.8" max="2" step="0.01" value={settings.earthCurvatureKFactor} onChange={(event) => updateSetting("earthCurvatureKFactor", event.target.value)} /></label>
        <label>Pluie mm/h<input type="number" min="0" step="1" value={settings.rainRateMmH} onChange={(event) => updateSetting("rainRateMmH", event.target.value)} /></label>
        <label>Perte pluie dB/km<input type="number" min="0" step="0.01" value={settings.rainLossDbPerKm} onChange={(event) => updateSetting("rainLossDbPerKm", event.target.value)} /></label>
        <label>Degagement Fresnel %<input type="number" min="1" max="100" step="1" value={settings.fresnelClearanceTarget} onChange={(event) => updateSetting("fresnelClearanceTarget", event.target.value)} /></label>
        <label>Disponibilite cible %<input type="number" min="90" max="99.999" step="0.01" value={settings.availabilityTarget} onChange={(event) => updateSetting("availabilityTarget", event.target.value)} /></label>
      </div>
    </Panel>
  );
}

function RadioCalculations({ calculations }) {
  return (
    <Panel title="Budget radio">
      <div className="calculation-panel-header">
        <span className={`quality-badge quality-${calculations.quality.level}`}>
          {calculations.quality.label}
        </span>
      </div>

      <dl className="calculation-grid">
        <div><dt>Frequence moyenne</dt><dd>{calculations.frequencyMhz.toFixed(0)} MHz</dd></div>
        <div><dt>FSPL</dt><dd>{formatDb(calculations.fsplDb)}</dd></div>
        <div><dt>Perte ombre topologique</dt><dd className="warning-text">{(calculations.downlink.extraLossDb - calculations.diffractionLossDb - calculations.rainLossDb - 2).toFixed(1)} dB</dd></div>
        <div><dt>Diffraction Deygout (P.526)</dt><dd>{formatDb(calculations.diffractionLossDb)}</dd></div>
        <div><dt>Affaiblissement multipath (P.530)</dt><dd>{formatDb(calculations.multipathFadeDb)}</dd></div>
        <div><dt>Bruit thermique+NF</dt><dd>{formatDbm(calculations.thermalNoiseFloorDbm)}</dd></div>
        <div><dt>Bruit utilise</dt><dd>{formatDbm(calculations.effectiveNoiseFloorDbm)}</dd></div>
        <div><dt>EIRP A</dt><dd>{formatDbm(calculations.downlink.eirpDbm)}</dd></div>
        <div><dt>EIRP B</dt><dd>{formatDbm(calculations.uplink.eirpDbm)}</dd></div>
        <div><dt>RSSI A vers B</dt><dd>{formatDbm(calculations.downlink.rssiDbm)}</dd></div>
        <div><dt>RSSI B vers A</dt><dd>{formatDbm(calculations.uplink.rssiDbm)}</dd></div>
        <div><dt>SNR minimal</dt><dd>{formatDb(calculations.worstSnrDb)}</dd></div>
        <div><dt>Marge minimale</dt><dd>{formatDb(calculations.worstMarginDb)}</dd></div>
        <div><dt>MCS optimal</dt><dd>{calculations.mcsInfo.modulation} {calculations.mcsInfo.coding} (MCS {calculations.mcsInfo.index})</dd></div>
        <div><dt>Capacite estimee (MCS)</dt><dd>{formatCapacityMbps(calculations.mcsCapacityMbps)}</dd></div>
        <div><dt>Disponibilite P.530</dt><dd>{calculations.availabilityPercent.toFixed(3)} %</dd></div>
      </dl>
    </Panel>
  );
}

function ProfileChart({ terrainProfile, fresnelProfile }) {
  const width = 740;
  const height = 240;
  const padding = 32;

  const pointsToMap = fresnelProfile || terrainProfile;
  const values = pointsToMap.flatMap((point) => {
    if (fresnelProfile) return [point.terrainM, point.lineOfSightM, point.fresnelLowerM];
    return [point.elevationM || point.terrainM];
  });

  const minValue = Math.floor(Math.min(...values) / 50) * 50 - 50;
  const maxValue = Math.ceil(Math.max(...values) / 50) * 50 + 50;
  const maxDistance = terrainProfile[terrainProfile.length - 1].distanceKm || 1;

  function x(distanceKm) {
    return padding + 10 + (distanceKm / maxDistance) * (width - padding * 2 - 20);
  }

  function y(value) {
    return height - padding - ((value - minValue) / (maxValue - minValue || 1)) * (height - padding * 2 - 20);
  }

  function pathForLine(points, accessor) {
    return points.map((point, index) => (
      `${index === 0 ? "M" : "L"} ${x(point.distanceKm).toFixed(2)} ${y(accessor(point)).toFixed(2)}`
    )).join(" ");
  }

  function pathForArea(points, accessor) {
    const topPath = pathForLine(points, accessor);
    return `${topPath} L ${x(points[points.length - 1].distanceKm).toFixed(2)} ${height - padding} L ${x(points[0].distanceKm).toFixed(2)} ${height - padding} Z`;
  }

  return (
    <svg className="profile-chart" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ width: "100%", height: "260px", display: "block" }}>
      <defs>
        <linearGradient id="terrainGradient" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="rgba(34, 197, 94, 0.5)" />
          <stop offset="100%" stopColor="rgba(34, 197, 94, 0.05)" />
        </linearGradient>
      </defs>

      {/* Grid lines horizontal */}
      {[0, 0.25, 0.5, 0.75, 1].map(pct => {
        const val = minValue + (maxValue - minValue) * pct;
        return <line key={val} x1={padding} y1={y(val)} x2={width - padding} y2={y(val)} stroke="#e2e8f0" strokeWidth="1" />
      })}

      {/* Terrain Area */}
      <path
        d={pathForArea(pointsToMap, (p) => p.terrainM || p.elevationM)}
        fill="url(#terrainGradient)"
        stroke="#22c55e"
        strokeWidth="1.5"
      />

      {/* Fresnel and LOS */}
      {fresnelProfile && (
        <>
          <path d={pathForLine(fresnelProfile, (p) => p.lineOfSightM)} stroke="#3b82f6" strokeWidth="2" strokeDasharray="6,4" fill="none" />
          <path d={pathForLine(fresnelProfile, (p) => p.fresnelLowerM)} stroke="#f97316" strokeWidth="1.5" strokeDasharray="4,4" fill="none" />
          {fresnelProfile.filter((p) => p.isObstructed).map((p, i) => (
            <circle key={i} cx={x(p.distanceKm)} cy={y(p.terrainM)} r="3" fill="#ef4444" />
          ))}

          <circle cx={x(fresnelProfile[0].distanceKm)} cy={y(fresnelProfile[0].lineOfSightM)} r="6" fill="#3b82f6" />
          <text x={x(fresnelProfile[0].distanceKm)} y={y(fresnelProfile[0].lineOfSightM) - 12} fill="#0f172a" fontSize="12" textAnchor="middle" fontWeight="bold">A</text>

          <circle cx={x(fresnelProfile[fresnelProfile.length - 1].distanceKm)} cy={y(fresnelProfile[fresnelProfile.length - 1].lineOfSightM)} r="6" fill="#22c55e" />
          <text x={x(fresnelProfile[fresnelProfile.length - 1].distanceKm)} y={y(fresnelProfile[fresnelProfile.length - 1].lineOfSightM) - 12} fill="#0f172a" fontSize="12" textAnchor="middle" fontWeight="bold">B</text>
        </>
      )}

      {/* Axis text */}
      <text x={padding + 10} y={height - 8} fill="#475569" fontSize="11">0 km</text>
      <text x={width - padding - 10} y={height - 8} fill="#475569" fontSize="11" textAnchor="end">{maxDistance.toFixed(2)} km</text>

      {/* Y Axis bounds */}
      <text x={padding - 5} y={y(maxValue) + 4} fill="#475569" fontSize="11" textAnchor="end">{maxValue.toFixed(0)}</text>
      <text x={padding - 5} y={y(minValue) + 4} fill="#475569" fontSize="11" textAnchor="end">{minValue.toFixed(0)}</text>
    </svg>
  );
}

function Recommendations({ recommendations }) {
  return (
    <Panel title="Recommandations automatiques">
      <ul className="recommendation-list">
        {recommendations.map((recommendation) => (
          <li key={recommendation}>{recommendation}</li>
        ))}
      </ul>
    </Panel>
  );
}

// ExpertFormulas removed as requested

function Panel({ title, children }) {
  return (
    <section className="panel-card">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function MetricGrid({ children }) {
  return <dl className="metric-grid">{children}</dl>;
}

function Metric({ label, value }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function buildEquipmentProfile(equipment) {
  const antenna = EQUIPMENT_CATALOG.antennas.find((item) => (
    item.id === equipment.antennaId
  ));
  const radio = EQUIPMENT_CATALOG.radios.find((item) => (
    item.id === equipment.radioId
  ));
  const custom = equipment.custom;

  return {
    antennaName: antenna ? antenna.name : custom.equipmentName,
    radioName: radio ? radio.name : custom.equipmentName,
    antennaType: antenna ? antenna.type : custom.antennaType,
    frequencyMhz: radio ? radio.frequencyMhz : custom.frequencyMhz,
    transmitPowerDbm: radio ? radio.transmitPowerDbm : custom.transmitPowerDbm,
    antennaGainDbi: antenna ? antenna.gainDbi : custom.antennaGainDbi,
    beamwidthDeg: antenna ? antenna.beamwidthDeg : custom.beamwidthDeg,
    receiverSensitivityDbm: radio
      ? radio.receiverSensitivityDbm
      : custom.receiverSensitivityDbm,
    channelWidthMhz: radio ? radio.channelWidthMhz : custom.channelWidthMhz,
    polarization: antenna ? antenna.polarization : custom.polarization
  };
}

function calculateRadioLink({
  distanceKm,
  surfaceDistanceKm,
  profileA,
  profileB,
  terrainProfile,
  linkSettings
}) {
  const frequencyMhz = getLinkFrequencyMhz(profileA, profileB);
  const frequencyGhz = frequencyMhz / 1000;
  const fsplDb = calculateFsplDb(distanceKm, frequencyMhz);
  const worstChannelWidthMhz = Math.max(profileA.channelWidthMhz, profileB.channelWidthMhz, 1);
  const thermalNoiseFloorDbm = calculateThermalNoiseFloorDbm(
    worstChannelWidthMhz,
    linkSettings.receiverNoiseFigureDb
  );
  const effectiveNoiseFloorDbm = Math.max(linkSettings.noiseFloorDbm, thermalNoiseFloorDbm);

  // ITU-R P.526 Deygout multi-knife-edge diffraction
  const diffractionLossDb = calculateDiffractionLossDb({
    surfaceDistanceKm,
    frequencyMhz,
    terrainProfile,
    antennaHeightA: linkSettings.antennaHeightA,
    antennaHeightB: linkSettings.antennaHeightB,
    kFactor: linkSettings.earthCurvatureKFactor
  });

  // Solid terrain shadowing block (for 5GHz+ no penetration)
  let terrainPenaltyDb = 0;
  if (terrainProfile && terrainProfile.length > 2) {
    const txHeightM = terrainProfile[0].elevationM + linkSettings.antennaHeightA;
    const rxHeightM = terrainProfile[terrainProfile.length - 1].elevationM + linkSettings.antennaHeightB;
    const targetDist = terrainProfile[terrainProfile.length - 1].distanceKm;
    let maxDeficit = 0;

    for (let k = 1; k < terrainProfile.length - 1; k++) {
      const pt = terrainProfile[k];
      const ratio = targetDist > 0 ? pt.distanceKm / targetDist : 0;
      const losH = txHeightM + (rxHeightM - txHeightM) * ratio;
      maxDeficit = Math.max(maxDeficit, pt.elevationM - losH);
    }

    if (maxDeficit > 0) {
      terrainPenaltyDb = maxDeficit * 2.0;
    }
  }

  // ITU-R P.530 multipath fading
  const pathInclinationMrad = getPathInclinationMrad(
    terrainProfile,
    linkSettings.antennaHeightA,
    linkSettings.antennaHeightB
  );
  const multipathFadeDb = distanceKm > 0.5
    ? calculateMultipathFadeDb(distanceKm, frequencyGhz, pathInclinationMrad, linkSettings.earthCurvatureKFactor)
    : 0;

  const rainLossDb = linkSettings.rainLossDbPerKm * distanceKm * (linkSettings.rainRateMmH / 25);
  const totalExtraLossDb = linkSettings.systemLossDb + rainLossDb + diffractionLossDb + terrainPenaltyDb;
  const downlink = calculateDirectionBudget({
    transmitter: profileA,
    receiver: profileB,
    fsplDb,
    extraLossDb: totalExtraLossDb,
    noiseFloorDbm: effectiveNoiseFloorDbm
  });
  const uplink = calculateDirectionBudget({
    transmitter: profileB,
    receiver: profileA,
    fsplDb,
    extraLossDb: totalExtraLossDb,
    noiseFloorDbm: effectiveNoiseFloorDbm
  });
  const worstMarginDb = Math.min(downlink.marginDb, uplink.marginDb);
  const worstSnrDb = Math.min(downlink.snrDb, uplink.snrDb);
  const fresnel = calculateFresnelProfile({
    surfaceDistanceKm,
    frequencyMhz,
    terrainProfile,
    antennaHeightA: linkSettings.antennaHeightA,
    antennaHeightB: linkSettings.antennaHeightB,
    clearanceTargetPercent: linkSettings.fresnelClearanceTarget,
    kFactor: linkSettings.earthCurvatureKFactor
  });

  // ITU-R P.530 availability
  const availabilityPercent = estimateAvailabilityP530(
    distanceKm,
    frequencyGhz,
    Math.max(worstMarginDb, 0),
    pathInclinationMrad
  );

  // MCS table lookup
  const mcsInfo = mcsTableLookup(worstSnrDb);
  const mcsCapacityMbps = mcsInfo.spectralEff * Math.max(worstChannelWidthMhz, 1) * 0.82;

  return {
    frequencyMhz,
    channelWidthMhz: worstChannelWidthMhz,
    fsplDb,
    rainLossDb,
    diffractionLossDb,
    multipathFadeDb,
    thermalNoiseFloorDbm,
    effectiveNoiseFloorDbm,
    downlink,
    uplink,
    worstMarginDb,
    worstSnrDb,
    fresnel,
    optimizedHeightM: Math.max(0, fresnel.requiredAdditionalHeightM),
    availabilityPercent,
    mcsInfo,
    mcsCapacityMbps,
    quality: getLinkQuality(worstMarginDb, worstSnrDb, fresnel.clearancePercent)
  };
}

function getLinkFrequencyMhz(profileA, profileB) {
  return (profileA.frequencyMhz + profileB.frequencyMhz) / 2;
}

function calculateFsplDb(distanceKm, frequencyMhz) {
  const safeDistanceKm = Math.max(distanceKm, 0.001);

  return 32.44 + 20 * Math.log10(safeDistanceKm) + 20 * Math.log10(frequencyMhz);
}

function calculateThermalNoiseFloorDbm(channelWidthMhz, receiverNoiseFigureDb = 7) {
  const bandwidthHz = Math.max(channelWidthMhz, 0.1) * 1e6;

  return -174 + 10 * Math.log10(bandwidthHz) + receiverNoiseFigureDb;
}

function calculateEffectiveNoiseFloorDbm(profileA, profileB, linkSettings) {
  const worstChannelWidthMhz = Math.max(profileA.channelWidthMhz, profileB.channelWidthMhz, 1);
  const thermalNoiseFloorDbm = calculateThermalNoiseFloorDbm(
    worstChannelWidthMhz,
    linkSettings.receiverNoiseFigureDb
  );

  return Math.max(linkSettings.noiseFloorDbm, thermalNoiseFloorDbm);
}

function calculateDirectionBudget({
  transmitter,
  receiver,
  fsplDb,
  extraLossDb,
  noiseFloorDbm
}) {
  const eirpDbm = transmitter.transmitPowerDbm + transmitter.antennaGainDbi;
  const rssiDbm =
    transmitter.transmitPowerDbm +
    transmitter.antennaGainDbi +
    receiver.antennaGainDbi -
    fsplDb -
    extraLossDb;
  const marginDb = rssiDbm - receiver.receiverSensitivityDbm;
  const snrDb = rssiDbm - noiseFloorDbm;

  return {
    eirpDbm,
    rssiDbm,
    marginDb,
    snrDb
  };
}

function calculateFresnelProfile({
  surfaceDistanceKm,
  frequencyMhz,
  terrainProfile,
  antennaHeightA,
  antennaHeightB,
  clearanceTargetPercent,
  kFactor = 1.33
}) {
  const frequencyGhz = frequencyMhz / 1000;
  const fallbackRadius = 17.32 * Math.sqrt((surfaceDistanceKm / 4) / frequencyGhz);

  if (terrainProfile.length < 2) {
    return {
      radiusMidpointM: fallbackRadius,
      requiredClearanceM: fallbackRadius * (clearanceTargetPercent / 100),
      worstClearanceM: Math.min(antennaHeightA, antennaHeightB),
      clearancePercent: 100,
      obstructionCount: 0,
      requiredAdditionalHeightM: 0,
      heightOptimization: {
        addToA: 0,
        addToB: 0,
        addBalanced: 0,
        recommended: "Aucune correction requise"
      },
      criticalObstacles: [],
      profile: []
    };
  }

  const startElevation = terrainProfile[0].elevationM + antennaHeightA;
  const endElevation = terrainProfile[terrainProfile.length - 1].elevationM + antennaHeightB;
  const totalDistanceKm = terrainProfile[terrainProfile.length - 1].distanceKm || surfaceDistanceKm;
  let worstClearanceM = Infinity;
  let worstClearancePercent = Infinity;
  let obstructionCount = 0;
  let radiusMidpointM = 0;
  const obstructedPoints = [];
  const fresnelProfile = terrainProfile.map((point, index) => {
    const ratio = totalDistanceKm === 0 ? 0 : point.distanceKm / totalDistanceKm;
    const lineOfSightM = startElevation + (endElevation - startElevation) * ratio;
    const d1 = point.distanceKm;
    const d2 = Math.max(totalDistanceKm - point.distanceKm, 0);
    const radiusM = totalDistanceKm === 0
      ? 0
      : 17.32 * Math.sqrt((d1 * d2) / (frequencyGhz * totalDistanceKm));
    const requiredClearanceM = radiusM * (clearanceTargetPercent / 100);
    const earthBulgeM = calculateEarthBulgeM(d1, d2, kFactor);
    const effectiveTerrainM = point.elevationM + earthBulgeM;
    const clearanceM = lineOfSightM - effectiveTerrainM;
    const clearancePercent = radiusM > 0 ? (clearanceM / radiusM) * 100 : 100;
    const deficitM = Math.max(0, requiredClearanceM - clearanceM);
    const isObstructed = deficitM > 0;

    if (Math.abs(ratio - 0.5) < 1 / terrainProfile.length) {
      radiusMidpointM = radiusM;
    }

    worstClearanceM = Math.min(worstClearanceM, clearanceM);
    worstClearancePercent = Math.min(worstClearancePercent, clearancePercent);
    obstructionCount += isObstructed ? 1 : 0;

    if (isObstructed) {
      obstructedPoints.push({
        index,
        distanceKm: point.distanceKm,
        ratio,
        terrainM: point.elevationM,
        effectiveTerrainM,
        earthBulgeM,
        lineOfSightM,
        radiusM,
        requiredClearanceM,
        clearanceM,
        deficitM
      });
    }

    return {
      index,
      distanceKm: point.distanceKm,
      ratio,
      terrainM: point.elevationM,
      effectiveTerrainM,
      earthBulgeM,
      lineOfSightM,
      fresnelLowerM: lineOfSightM - requiredClearanceM,
      radiusM,
      requiredClearanceM,
      clearanceM,
      deficitM,
      clearancePercent,
      isObstructed
    };
  });
  const heightOptimization = calculateHeightOptimization(obstructedPoints);
  const criticalObstacles = obstructedPoints
    .sort((first, second) => second.deficitM - first.deficitM)
    .slice(0, 5);

  return {
    radiusMidpointM,
    requiredClearanceM: radiusMidpointM * (clearanceTargetPercent / 100),
    worstClearanceM,
    clearancePercent: worstClearancePercent,
    obstructionCount,
    requiredAdditionalHeightM: Math.min(
      heightOptimization.addToA,
      heightOptimization.addToB,
      heightOptimization.addBalanced
    ),
    heightOptimization,
    criticalObstacles,
    profile: fresnelProfile
  };
}

function calculateHeightOptimization(obstructedPoints) {
  if (obstructedPoints.length === 0) {
    return {
      addToA: 0,
      addToB: 0,
      addBalanced: 0,
      recommended: "Aucune correction requise"
    };
  }

  const addToA = Math.max(...obstructedPoints.map((point) => (
    point.ratio >= 1 ? Infinity : point.deficitM / (1 - point.ratio)
  )));
  const addToB = Math.max(...obstructedPoints.map((point) => (
    point.ratio <= 0 ? Infinity : point.deficitM / point.ratio
  )));
  const addBalanced = Math.max(...obstructedPoints.map((point) => point.deficitM));
  const options = [
    { key: "addToA", label: "Augmenter uniquement A", value: addToA },
    { key: "addToB", label: "Augmenter uniquement B", value: addToB },
    { key: "addBalanced", label: "Repartir sur A et B", value: addBalanced }
  ].filter((option) => Number.isFinite(option.value));
  const bestOption = options.sort((first, second) => first.value - second.value)[0];

  return {
    addToA: Number.isFinite(addToA) ? addToA : 0,
    addToB: Number.isFinite(addToB) ? addToB : 0,
    addBalanced,
    recommended: bestOption ? bestOption.label : "Ajouter un relais intermediaire"
  };
}

/* ── ITU-R P.530: Multipath fade and availability ── */

const MCS_TABLE = [
  { index: 0, modulation: "BPSK", coding: "1/2", minSnrDb: -2, spectralEff: 0.15 },
  { index: 1, modulation: "QPSK", coding: "1/2", minSnrDb: 2, spectralEff: 0.60 },
  { index: 2, modulation: "QPSK", coding: "3/4", minSnrDb: 5, spectralEff: 0.90 },
  { index: 3, modulation: "16-QAM", coding: "1/2", minSnrDb: 9, spectralEff: 1.20 },
  { index: 4, modulation: "16-QAM", coding: "3/4", minSnrDb: 12, spectralEff: 1.80 },
  { index: 5, modulation: "64-QAM", coding: "2/3", minSnrDb: 16, spectralEff: 2.40 },
  { index: 6, modulation: "64-QAM", coding: "3/4", minSnrDb: 19, spectralEff: 3.60 },
  { index: 7, modulation: "64-QAM", coding: "5/6", minSnrDb: 21, spectralEff: 4.00 },
  { index: 8, modulation: "256-QAM", coding: "3/4", minSnrDb: 25, spectralEff: 5.40 },
  { index: 9, modulation: "256-QAM", coding: "5/6", minSnrDb: 28, spectralEff: 6.00 },
  { index: 10, modulation: "1024-QAM", coding: "3/4", minSnrDb: 32, spectralEff: 7.50 },
  { index: 11, modulation: "1024-QAM", coding: "5/6", minSnrDb: 35, spectralEff: 8.30 },
];

function mcsTableLookup(snrDb) {
  let best = MCS_TABLE[0];
  for (const entry of MCS_TABLE) {
    if (snrDb >= entry.minSnrDb) best = entry;
  }
  return best;
}

function getPathInclinationMrad(terrainProfile, antennaHeightA, antennaHeightB) {
  if (!terrainProfile || terrainProfile.length < 2) return 1;
  const hA = terrainProfile[0].elevationM + antennaHeightA;
  const hB = terrainProfile[terrainProfile.length - 1].elevationM + antennaHeightB;
  const totalDist = terrainProfile[terrainProfile.length - 1].distanceKm;
  if (totalDist <= 0) return 1;
  return Math.abs(hB - hA) / (totalDist * 1000) * 1000;
}

function calculateMultipathFadeDb(distanceKm, frequencyGhz, pathInclinationMrad, kFactor) {
  const kCl = 5e-7;
  const epsP = Math.max(Math.abs(pathInclinationMrad), 0.001);
  const p0 = kCl * Math.pow(Math.max(distanceKm, 0.1), 3.2) *
    Math.pow(1 + epsP, -0.97) *
    Math.pow(Math.max(frequencyGhz, 0.1), 0.93);
  const fadeDb = Math.max(0, -10 * Math.log10(Math.max(p0, 1e-12)));
  return Math.min(fadeDb, 25);
}

function estimateAvailabilityP530(distanceKm, frequencyGhz, fadeMarginDb, pathInclinationMrad) {
  const kCl = 5e-7;
  const epsP = Math.max(Math.abs(pathInclinationMrad), 0.001);
  const p0 = kCl * Math.pow(Math.max(distanceKm, 0.1), 3.2) *
    Math.pow(1 + epsP, -0.97) *
    Math.pow(Math.max(frequencyGhz, 0.1), 0.93);
  const outageFraction = p0 * Math.pow(10, -fadeMarginDb / 10);
  return Math.min(100, Math.max(0, 100 * (1 - outageFraction)));
}

function getLinkQuality(worstMarginDb, worstSnrDb, clearancePercent) {
  if (worstMarginDb >= 20 && worstSnrDb >= 25 && clearancePercent >= 80) {
    return { level: "excellent", label: "Excellent" };
  }

  if (worstMarginDb >= 10 && worstSnrDb >= 15 && clearancePercent >= 60) {
    return { level: "good", label: "Bon" };
  }

  if (worstMarginDb >= 0 && worstSnrDb >= 8 && clearancePercent >= 40) {
    return { level: "medium", label: "Moyen" };
  }

  return { level: "weak", label: "Faible" };
}

function buildRecommendations(calculations, settings) {
  if (!calculations) {
    return ["Place les deux sites pour generer les recommandations."];
  }

  const recommendations = [];

  if (calculations.worstMarginDb < 10) {
    recommendations.push("Augmenter le gain antenne, reduire la distance ou choisir une radio plus sensible.");
  }

  if (calculations.worstSnrDb < 15) {
    recommendations.push("Scanner le spectre local et choisir un canal moins bruite.");
  }

  if (calculations.fresnel.clearancePercent < settings.fresnelClearanceTarget) {
    recommendations.push(`${calculations.fresnel.heightOptimization.recommended} : prevoir environ ${formatMeters(calculations.optimizedHeightM)} de correction minimale, ou creer un relais intermediaire.`);
  }

  if (calculations.rainLossDb > 3) {
    recommendations.push("Prevoir plus de marge pluie ou reduire la frequence si la disponibilite est critique.");
  }

  if (calculations.diffractionLossDb > 1.5) {
    recommendations.push("La diffraction est elevee: augmenter les hauteurs, degager le trajet ou ajouter un relais.");
  }

  if (recommendations.length === 0) {
    recommendations.push("Le lien est coherent. Verifier quand meme la ligne de vue et le bruit sur site.");
  }

  return recommendations;
}

async function buildTopographyHeatmap({
  center,
  profileA,
  profileB,
  pointB,
  clients,
  linkSettings,
  maxDistanceKm,
  signal
}) {
  const radialGrid = buildRadialGrid(center, clamp(maxDistanceKm * 1.3, 2, 40));
  const frequencyMhz = getLinkFrequencyMhz(profileA, profileB);
  const effectiveNoiseFloorDbm = calculateEffectiveNoiseFloorDbm(profileA, profileB, linkSettings);
  const boresightBearingDeg = getTxBoresightBearingDeg(center, pointB, clients);
  const allSamples = radialGrid.flatMap((ray) => ray.samples);
  const elevations = await fetchElevationsForSamplesChunked(allSamples, signal);
  let elevationIndex = 0;

  const terrainRays = radialGrid.map((ray) => {
    const samples = ray.samples.map((sample) => ({
      ...sample,
      elevationM: elevations[elevationIndex++]
    }));

    return {
      bearingStartDeg: ray.bearingStartDeg,
      bearingEndDeg: ray.bearingEndDeg,
      samples
    };
  });

  const txBaseElevationM = terrainRays[0]?.samples[0]?.elevationM ?? 0;
  const txHeightM = txBaseElevationM + linkSettings.antennaHeightA;
  const rxHeightM = linkSettings.antennaHeightB;

  return terrainRays.flatMap((ray, rayIndex) => (
    ray.samples.slice(1).map((sample, sampleIndex) => {
      const previousSample = ray.samples[sampleIndex];
      const pathSamples = ray.samples.slice(0, sampleIndex + 2);
      const terrainPenaltyDb = evaluateTerrainPenaltyDb({
        txHeightM,
        rxHeightM,
        samples: pathSamples
      });
      const diffractionLossDb = calculateDiffractionLossDb({
        surfaceDistanceKm: sample.distanceKm,
        frequencyMhz,
        terrainProfile: pathSamples.map((item) => ({
          distanceKm: item.distanceKm,
          elevationM: item.elevationM
        })),
        antennaHeightA: linkSettings.antennaHeightA,
        antennaHeightB: linkSettings.antennaHeightB,
        kFactor: linkSettings.earthCurvatureKFactor
      });
      const txGainOffAxisPenaltyDb = calculateTxOffAxisPenaltyDb({
        beamwidthDeg: profileA.beamwidthDeg,
        boresightBearingDeg,
        targetBearingDeg: getBearingDeg(center, { lat: sample.lat, lng: sample.lng })
      });
      const baseBudget = calculateDirectionBudget({
        transmitter: profileA,
        receiver: profileB,
        fsplDb: calculateFsplDb(sample.distanceKm, frequencyMhz),
        extraLossDb:
          linkSettings.systemLossDb +
          (linkSettings.rainLossDbPerKm * sample.distanceKm * (linkSettings.rainRateMmH / 25)) +
          diffractionLossDb +
          txGainOffAxisPenaltyDb,
        noiseFloorDbm: effectiveNoiseFloorDbm
      });
      const marginDb = baseBudget.marginDb - terrainPenaltyDb;
      const snrDb = baseBudget.snrDb - terrainPenaltyDb;

      return {
        id: `heat-${rayIndex}-${sampleIndex}`,
        color: getCoverageColorFromMargin(marginDb),
        fillOpacity: getCoverageOpacity(sampleIndex),
        coordinates: [
          [previousSample.lngStart, previousSample.latStart],
          [previousSample.lngEnd, previousSample.latEnd],
          [sample.lngEnd, sample.latEnd],
          [sample.lngStart, sample.latStart],
          [previousSample.lngStart, previousSample.latStart]
        ],
        marginDb,
        capacityMbps: estimateLinkCapacityMbps(snrDb, profileB.channelWidthMhz),
        intensity: getHeatmapIntensityFromMargin(marginDb)
      };
    })
  ));
}

function buildRadialGrid(center, maxDistanceKm) {
  const rays = [];
  const stepDistanceKm = maxDistanceKm / HEATMAP_DISTANCE_STEPS;

  for (let bearingIndex = 0; bearingIndex < HEATMAP_BEARING_STEPS; bearingIndex += 1) {
    const bearingStartDeg = (bearingIndex / HEATMAP_BEARING_STEPS) * 360;
    const bearingEndDeg = ((bearingIndex + 1) / HEATMAP_BEARING_STEPS) * 360;
    const samples = [];

    for (let distanceIndex = 0; distanceIndex <= HEATMAP_DISTANCE_STEPS; distanceIndex += 1) {
      const distanceKm = stepDistanceKm * distanceIndex;
      const pointOnStartBearing = projectPoint(center, distanceKm, bearingStartDeg);
      const pointOnEndBearing = projectPoint(center, distanceKm, bearingEndDeg);
      const midpointBearing = (bearingStartDeg + bearingEndDeg) / 2;
      const midpointPoint = projectPoint(center, distanceKm, midpointBearing);

      samples.push({
        distanceKm,
        lat: midpointPoint.lat,
        lng: midpointPoint.lng,
        latStart: pointOnStartBearing.lat,
        lngStart: pointOnStartBearing.lng,
        latEnd: pointOnEndBearing.lat,
        lngEnd: pointOnEndBearing.lng
      });
    }

    rays.push({
      bearingStartDeg,
      bearingEndDeg,
      samples
    });
  }

  return rays;
}

function projectPoint(origin, distanceKm, bearingDeg) {
  const earthRadiusKm = 6371;
  const angularDistance = distanceKm / earthRadiusKm;
  const bearing = toRadians(bearingDeg);
  const lat1 = toRadians(origin.lat);
  const lng1 = toRadians(origin.lng);
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDistance) +
    Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearing)
  );
  const lng2 = lng1 + Math.atan2(
    Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(lat1),
    Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2)
  );

  return {
    lat: lat2 * (180 / Math.PI),
    lng: lng2 * (180 / Math.PI)
  };
}

function getBearingDeg(from, to) {
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const deltaLng = toRadians(to.lng - from.lng);
  const y = Math.sin(deltaLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(deltaLng);
  const bearing = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;

  return bearing;
}

function getTxBoresightBearingDeg(center, pointB, clients) {
  if (pointB) {
    return getBearingDeg(center, pointB);
  }

  if (clients.length > 0) {
    const vectors = clients.map((client) => {
      const bearing = getBearingDeg(center, client.position);
      const radians = toRadians(bearing);

      return {
        x: Math.cos(radians),
        y: Math.sin(radians)
      };
    });
    const avgX = vectors.reduce((sum, vector) => sum + vector.x, 0) / vectors.length;
    const avgY = vectors.reduce((sum, vector) => sum + vector.y, 0) / vectors.length;
    const avgBearing = (Math.atan2(avgY, avgX) * 180 / Math.PI + 360) % 360;

    return avgBearing;
  }

  return 0;
}

/* ── Realistic antenna radiation pattern (strictly directional) ── */
function antennaPatternGainDb(beamwidthDeg, offAxisDeg) {
  const safeBeamwidth = Math.max(beamwidthDeg, 3);
  const absAngle = Math.min(Math.abs(offAxisDeg % 360), 180);

  // Cut off side lobes heavily so visual mapping represents a clean sector/beam
  if (absAngle > safeBeamwidth * 1.2) {
    return -100;
  }

  const n = Math.log(2) / Math.log(1 / Math.cos(toRadians(safeBeamwidth / 2)));
  const cosTheta = Math.cos(toRadians(absAngle));
  return cosTheta > 0 ? 10 * Math.log10(Math.pow(cosTheta, n)) : -100;
}

function calculateTxOffAxisPenaltyDb({ beamwidthDeg, boresightBearingDeg, targetBearingDeg }) {
  const deltaDeg = getSmallestAngularDeltaDeg(boresightBearingDeg, targetBearingDeg);
  const patternDb = antennaPatternGainDb(beamwidthDeg, deltaDeg);
  return Math.max(0, -patternDb);
}

function getSmallestAngularDeltaDeg(firstDeg, secondDeg) {
  const raw = Math.abs(firstDeg - secondDeg) % 360;

  return raw > 180 ? 360 - raw : raw;
}

function evaluateTerrainPenaltyDb({ txHeightM, rxHeightM, samples }) {
  if (samples.length < 2) {
    return 0;
  }

  const target = samples[samples.length - 1];
  const rxTopM = target.elevationM + rxHeightM;
  let maxDeficitM = 0;

  for (let index = 1; index < samples.length - 1; index += 1) {
    const point = samples[index];
    const ratio = target.distanceKm === 0 ? 0 : point.distanceKm / target.distanceKm;
    const losHeightM = txHeightM + (rxTopM - txHeightM) * ratio;
    const terrainDeficitM = point.elevationM - losHeightM;
    maxDeficitM = Math.max(maxDeficitM, terrainDeficitM);
  }

  if (maxDeficitM <= 0) {
    return 0;
  }

  return maxDeficitM * 0.22;
}

function calculateEarthBulgeM(d1Km, d2Km, kFactor = 1.33) {
  const safeKFactor = Math.max(kFactor, 0.8);

  return (d1Km * d2Km) / (12.75 * safeKFactor);
}

/* ── ITU-R P.526: Deygout multi-knife-edge diffraction ── */
function computeVParameter(samples, idx, startM, endM, totalDist, fGhz, kFactor) {
  const pt = samples[idx];
  const d1 = pt.distanceKm;
  const d2 = Math.max(totalDist - d1, 0.001);
  const ratio = totalDist > 0 ? d1 / totalDist : 0;
  const losM = startM + (endM - startM) * ratio;
  const bulge = calculateEarthBulgeM(d1, d2, kFactor);
  const effectiveM = pt.elevationM + bulge;
  const obstructionM = effectiveM - losM;
  const r1 = 17.32 * Math.sqrt((d1 * d2) / (fGhz * totalDist));
  if (r1 <= 0) return -999;
  return (obstructionM * Math.SQRT2) / r1;
}

function knifeEdgeLoss(v) {
  if (v <= -0.78) return 0;
  return Math.max(0, 6.9 + 20 * Math.log10(Math.sqrt((v - 0.1) ** 2 + 1) + v - 0.1));
}

function calculateDiffractionLossDb({
  surfaceDistanceKm,
  frequencyMhz,
  terrainProfile,
  antennaHeightA,
  antennaHeightB,
  kFactor = 1.33
}) {
  if (terrainProfile.length < 3 || surfaceDistanceKm <= 0) return 0;

  const startM = terrainProfile[0].elevationM + antennaHeightA;
  const endM = terrainProfile[terrainProfile.length - 1].elevationM + antennaHeightB;
  const fGhz = frequencyMhz / 1000;

  // Find principal obstacle (highest v-parameter)
  let mainIdx = -1;
  let mainV = -Infinity;
  for (let i = 1; i < terrainProfile.length - 1; i++) {
    const v = computeVParameter(terrainProfile, i, startM, endM, surfaceDistanceKm, fGhz, kFactor);
    if (v > mainV) { mainV = v; mainIdx = i; }
  }

  if (mainIdx < 0 || mainV <= -0.78) return 0;
  const mainLoss = knifeEdgeLoss(mainV);

  // Deygout secondary: Tx -> main obstacle
  let secLoss1 = 0;
  if (mainIdx > 1) {
    const subSamples = terrainProfile.slice(0, mainIdx + 1);
    const subDist = terrainProfile[mainIdx].distanceKm;
    let secV = -Infinity;
    for (let i = 1; i < subSamples.length - 1; i++) {
      const v = computeVParameter(subSamples, i, startM, terrainProfile[mainIdx].elevationM, subDist, fGhz, kFactor);
      secV = Math.max(secV, v);
    }
    if (secV > -0.78) secLoss1 = knifeEdgeLoss(secV);
  }

  // Deygout secondary: main obstacle -> Rx
  let secLoss2 = 0;
  if (mainIdx < terrainProfile.length - 2) {
    const subSamples = terrainProfile.slice(mainIdx);
    const remapped = subSamples.map((s) => ({
      ...s,
      distanceKm: s.distanceKm - terrainProfile[mainIdx].distanceKm
    }));
    const subDist = surfaceDistanceKm - terrainProfile[mainIdx].distanceKm;
    let secV = -Infinity;
    for (let i = 1; i < remapped.length - 1; i++) {
      const v = computeVParameter(remapped, i, terrainProfile[mainIdx].elevationM, endM, subDist, fGhz, kFactor);
      secV = Math.max(secV, v);
    }
    if (secV > -0.78) secLoss2 = knifeEdgeLoss(secV);
  }

  return mainLoss + secLoss1 + secLoss2;
}

function buildFallbackHeatmapCells({
  center,
  profileA,
  profileB,
  pointB,
  clients,
  linkSettings,
  maxDistanceKm
}) {
  const radialGrid = buildRadialGrid(center, clamp(maxDistanceKm * 1.1, 2, 28));
  const frequencyMhz = getLinkFrequencyMhz(profileA, profileB);
  const effectiveNoiseFloorDbm = calculateEffectiveNoiseFloorDbm(profileA, profileB, linkSettings);
  const boresightBearingDeg = getTxBoresightBearingDeg(center, pointB, clients);

  return radialGrid.flatMap((ray, rayIndex) => (
    ray.samples.slice(1).map((sample, sampleIndex) => {
      const previousSample = ray.samples[sampleIndex];
      const fsplDb = calculateFsplDb(sample.distanceKm, frequencyMhz);
      const rainLossDb = linkSettings.rainLossDbPerKm * sample.distanceKm * (linkSettings.rainRateMmH / 25);
      const txGainOffAxisPenaltyDb = calculateTxOffAxisPenaltyDb({
        beamwidthDeg: profileA.beamwidthDeg,
        boresightBearingDeg,
        targetBearingDeg: getBearingDeg(center, { lat: sample.lat, lng: sample.lng })
      });
      const budget = calculateDirectionBudget({
        transmitter: profileA,
        receiver: profileB,
        fsplDb,
        extraLossDb: linkSettings.systemLossDb + rainLossDb + txGainOffAxisPenaltyDb,
        noiseFloorDbm: effectiveNoiseFloorDbm
      });

      return {
        id: `fallback-heat-${rayIndex}-${sampleIndex}`,
        color: getCoverageColorFromMargin(budget.marginDb),
        fillOpacity: getCoverageOpacity(sampleIndex),
        coordinates: [
          [previousSample.lngStart, previousSample.latStart],
          [previousSample.lngEnd, previousSample.latEnd],
          [sample.lngEnd, sample.latEnd],
          [sample.lngStart, sample.latStart],
          [previousSample.lngStart, previousSample.latStart]
        ],
        marginDb: budget.marginDb,
        capacityMbps: estimateLinkCapacityMbps(budget.snrDb, profileB.channelWidthMhz),
        intensity: getHeatmapIntensityFromMargin(budget.marginDb)
      };
    })
      .filter(cell => cell.marginDb >= -10)
  ));
}

function getHeatmapIntensityFromMargin(marginDb) {
  return clamp((marginDb + 12) / 36, 0, 1);
}

function getCoverageColorFromMargin(marginDb) {
  const score = getHeatmapIntensityFromMargin(marginDb);

  if (score < 0.2) {
    return "#60a5fa";
  }
  if (score < 0.4) {
    return "#22d3ee";
  }
  if (score < 0.6) {
    return "#22c55e";
  }
  if (score < 0.8) {
    return "#fde047";
  }
  if (score < 0.92) {
    return "#fb923c";
  }

  return "#ef4444";
}

function getCoverageColorFromCapacity(capacityMbps = 0) {
  if (capacityMbps < 1) {
    return "transparent";
  }
  if (capacityMbps < 40) {
    return "#60a5fa";
  }
  if (capacityMbps < 90) {
    return "#22d3ee";
  }
  if (capacityMbps < 170) {
    return "#22c55e";
  }
  if (capacityMbps < 250) {
    return "#fde047";
  }
  if (capacityMbps < 330) {
    return "#fb923c";
  }

  return "#ef4444";
}

function getCoverageOpacity(distanceIndex, distanceSteps, marginDb = 0, opacityBaseline = 0) {
  if (marginDb < -10) return 0;
  return 0.16 + ((distanceIndex + 1) / distanceSteps) * 0.26;
}

function estimateLinkCapacityMbps(snrDb, channelWidthMhz = 40) {
  const mcs = mcsTableLookup(snrDb);
  return mcs.spectralEff * Math.max(channelWidthMhz, 1) * 0.82;
}

function buildPathSamples(pointA, pointB, count) {
  const totalDistanceKm = getGeodesicDistanceInKm(pointA, pointB);

  return Array.from({ length: count }, (_, index) => {
    const ratio = count === 1 ? 0 : index / (count - 1);

    return {
      lat: pointA.lat + (pointB.lat - pointA.lat) * ratio,
      lng: pointA.lng + (pointB.lng - pointA.lng) * ratio,
      ratio,
      distanceKm: totalDistanceKm * ratio
    };
  });
}

async function fetchTerrainRgbElevations(samples, signal) {
  const ZOOM = 12; // Z=12 provides ~38m per pixel, great balance of detail and performance

  function lon2tile(lon, zoom) { return (lon + 180) / 360 * Math.pow(2, zoom); }
  function lat2tile(lat, zoom) { return (1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * Math.pow(2, zoom); }

  const tileMap = new Map();
  samples.forEach((sample, index) => {
    const tx = lon2tile(sample.lng, ZOOM);
    const ty = lat2tile(sample.lat, ZOOM);
    const tileX = Math.floor(tx);
    const tileY = Math.floor(ty);
    const relX = tx - tileX;
    const relY = ty - tileY;
    const tileKey = `${tileX}-${tileY}`;

    if (!tileMap.has(tileKey)) {
      tileMap.set(tileKey, { z: ZOOM, x: tileX, y: tileY, points: [] });
    }
    tileMap.get(tileKey).points.push({ index, relX, relY });
  });

  const results = new Float32Array(samples.length);

  const promises = Array.from(tileMap.values()).map(async (tileInfo) => {
    const url = `https://api.maptiler.com/tiles/terrain-rgb-v2/${tileInfo.z}/${tileInfo.x}/${tileInfo.y}.webp?key=${MAPTILER_KEY}`;
    try {
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error("Tile fetch failed");
      const blob = await response.blob();
      const bitmap = await createImageBitmap(blob);

      const width = bitmap.width;
      const height = bitmap.height;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0);
      const imageData = ctx.getImageData(0, 0, width, height).data;

      for (const p of tileInfo.points) {
        const exactPx = Math.max(0, Math.min(width - 1, Math.floor(p.relX * width)));
        const exactPy = Math.max(0, Math.min(height - 1, Math.floor(p.relY * height)));
        const dataIdx = (exactPy * width + exactPx) * 4;
        const R = imageData[dataIdx];
        const G = imageData[dataIdx + 1];
        const B = imageData[dataIdx + 2];
        results[p.index] = -10000 + ((R * 256 * 256 + G * 256 + B) * 0.1);
      }
    } catch (err) {
      if (err.name !== "AbortError") console.warn("Terrain RGB fetch error:", err);
      for (const p of tileInfo.points) results[p.index] = 0;
    }
  });

  await Promise.all(promises);
  return Array.from(results);
}

function getHaversineDistanceInKm(pointA, pointB) {
  const earthRadiusKm = 6371;
  const lat1 = toRadians(pointA.lat);
  const lat2 = toRadians(pointB.lat);
  const deltaLat = toRadians(pointB.lat - pointA.lat);
  const deltaLng = toRadians(pointB.lng - pointA.lng);

  const haversine =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLng / 2) ** 2;

  return 2 * earthRadiusKm * Math.atan2(
    Math.sqrt(haversine),
    Math.sqrt(1 - haversine)
  );
}

function getGeodesicDistanceInKm(pointA, pointB) {
  const semiMajorAxis = 6378137;
  const flattening = 1 / 298.257223563;
  const semiMinorAxis = (1 - flattening) * semiMajorAxis;
  const phi1 = toRadians(pointA.lat);
  const phi2 = toRadians(pointB.lat);
  const reducedLat1 = Math.atan((1 - flattening) * Math.tan(phi1));
  const reducedLat2 = Math.atan((1 - flattening) * Math.tan(phi2));
  const longitudeDelta = toRadians(pointB.lng - pointA.lng);
  const sinReducedLat1 = Math.sin(reducedLat1);
  const cosReducedLat1 = Math.cos(reducedLat1);
  const sinReducedLat2 = Math.sin(reducedLat2);
  const cosReducedLat2 = Math.cos(reducedLat2);
  let lambda = longitudeDelta;
  let previousLambda;
  let sinSigma = 0;
  let cosSigma = 0;
  let sigma = 0;
  let sinAlpha = 0;
  let cosSqAlpha = 0;
  let cos2SigmaM = 0;
  let iterations = 100;

  do {
    const sinLambda = Math.sin(lambda);
    const cosLambda = Math.cos(lambda);

    sinSigma = Math.sqrt(
      (cosReducedLat2 * sinLambda) ** 2 +
      (
        cosReducedLat1 * sinReducedLat2 -
        sinReducedLat1 * cosReducedLat2 * cosLambda
      ) ** 2
    );

    if (sinSigma === 0) {
      return 0;
    }

    cosSigma =
      sinReducedLat1 * sinReducedLat2 +
      cosReducedLat1 * cosReducedLat2 * cosLambda;
    sigma = Math.atan2(sinSigma, cosSigma);
    sinAlpha = cosReducedLat1 * cosReducedLat2 * sinLambda / sinSigma;
    cosSqAlpha = 1 - sinAlpha ** 2;
    cos2SigmaM = cosSqAlpha === 0
      ? 0
      : cosSigma - (2 * sinReducedLat1 * sinReducedLat2 / cosSqAlpha);

    const coefficient =
      flattening / 16 *
      cosSqAlpha *
      (4 + flattening * (4 - 3 * cosSqAlpha));

    previousLambda = lambda;
    lambda =
      longitudeDelta +
      (1 - coefficient) *
      flattening *
      sinAlpha *
      (
        sigma +
        coefficient *
        sinSigma *
        (
          cos2SigmaM +
          coefficient *
          cosSigma *
          (-1 + 2 * cos2SigmaM ** 2)
        )
      );
  } while (Math.abs(lambda - previousLambda) > 1e-12 && --iterations > 0);

  if (iterations === 0) {
    return getHaversineDistanceInKm(pointA, pointB);
  }

  const uSq =
    cosSqAlpha *
    (semiMajorAxis ** 2 - semiMinorAxis ** 2) /
    semiMinorAxis ** 2;
  const distanceCoefficientA =
    1 +
    uSq / 16384 *
    (4096 + uSq * (-768 + uSq * (320 - 175 * uSq)));
  const distanceCoefficientB =
    uSq / 1024 *
    (256 + uSq * (-128 + uSq * (74 - 47 * uSq)));
  const deltaSigma =
    distanceCoefficientB *
    sinSigma *
    (
      cos2SigmaM +
      distanceCoefficientB / 4 *
      (
        cosSigma * (-1 + 2 * cos2SigmaM ** 2) -
        distanceCoefficientB / 6 *
        cos2SigmaM *
        (-3 + 4 * sinSigma ** 2) *
        (-3 + 4 * cosSigma ** 2)
      )
    );

  return semiMinorAxis * distanceCoefficientA * (sigma - deltaSigma) / 1000;
}

function getDistanceWithElevationInKm(surfaceDistanceKm, elevations) {
  if (!elevations) {
    return surfaceDistanceKm;
  }

  const elevationDiffKm = Math.abs(elevations.pointB - elevations.pointA) / 1000;

  return Math.sqrt(surfaceDistanceKm ** 2 + elevationDiffKm ** 2);
}

function buildReportRows({
  pointA,
  pointB,
  clients,
  profileA,
  profileB,
  linkSettings,
  radioCalculations
}) {
  const rows = [
    ["Champ", "Valeur"],
    ["Site A", pointA ? formatLatLng(pointA) : "-"],
    ["Site B", pointB ? formatLatLng(pointB) : "-"],
    ["Clients PtMP", clients.length],
    ["Antenne A", profileA.antennaName],
    ["Radio A", profileA.radioName],
    ["Antenne B", profileB.antennaName],
    ["Radio B", profileB.radioName],
    ["Hauteur antenne A", linkSettings.antennaHeightA],
    ["Hauteur antenne B", linkSettings.antennaHeightB]
  ];

  if (radioCalculations) {
    rows.push(
      ["FSPL dB", radioCalculations.fsplDb.toFixed(2)],
      ["Diffraction Deygout P.526 dB", radioCalculations.diffractionLossDb.toFixed(2)],
      ["Perte Ombre Topologique dB", (radioCalculations.downlink.extraLossDb - radioCalculations.diffractionLossDb - radioCalculations.rainLossDb - linkSettings.systemLossDb).toFixed(2)],
      ["Affaiblissement multipath P.530 dB", radioCalculations.multipathFadeDb.toFixed(2)],
      ["RSSI A vers B dBm", radioCalculations.downlink.rssiDbm.toFixed(2)],
      ["RSSI B vers A dBm", radioCalculations.uplink.rssiDbm.toFixed(2)],
      ["SNR minimal dB", radioCalculations.worstSnrDb.toFixed(2)],
      ["Marge minimale dB", radioCalculations.worstMarginDb.toFixed(2)],
      ["MCS optimal", `${radioCalculations.mcsInfo.modulation} ${radioCalculations.mcsInfo.coding} (MCS ${radioCalculations.mcsInfo.index})`],
      ["Capacite MCS Mbps", radioCalculations.mcsCapacityMbps.toFixed(1)],
      ["Disponibilite P.530 %", radioCalculations.availabilityPercent.toFixed(3)],
      ["Obstacles Fresnel", radioCalculations.fresnel.obstructionCount]
    );
  }

  return rows;
}

function loadAuthSession() {
  try {
    const session = JSON.parse(localStorage.getItem(AUTH_SESSION_STORAGE_KEY));
    const users = loadUsers();
    const user = users.find((item) => item.id === session?.userId);

    return user ? createSessionUser(user) : null;
  } catch {
    return null;
  }
}

function loadUsers() {
  try {
    return JSON.parse(localStorage.getItem(AUTH_USERS_STORAGE_KEY)) ?? [];
  } catch {
    return [];
  }
}

function saveUsers(users) {
  localStorage.setItem(AUTH_USERS_STORAGE_KEY, JSON.stringify(users));
}

async function registerUser({
  fullName,
  email,
  organization,
  password,
  confirmPassword
}) {
  const normalizedEmail = normalizeEmail(email);
  const trimmedName = fullName.trim();

  if (trimmedName.length < 2) {
    throw new Error("Le nom complet est obligatoire.");
  }

  if (!isValidEmail(normalizedEmail)) {
    throw new Error("Adresse email invalide.");
  }

  if (password.length < 6) {
    throw new Error("Le mot de passe doit contenir au moins 6 caracteres.");
  }

  if (password !== confirmPassword) {
    throw new Error("Les mots de passe ne correspondent pas.");
  }

  const users = loadUsers();

  if (users.some((user) => user.email === normalizedEmail)) {
    throw new Error("Un compte existe deja avec cette adresse email.");
  }

  const now = new Date().toISOString();
  const user = {
    id: crypto.randomUUID(),
    fullName: trimmedName,
    email: normalizedEmail,
    organization: organization.trim(),
    role: "Utilisateur",
    passwordHash: await hashPassword(password),
    createdAt: now,
    updatedAt: now
  };

  saveUsers([...users, user]);
  saveSession(user.id);

  return createSessionUser(user);
}

async function loginUser({ email, password }) {
  const normalizedEmail = normalizeEmail(email);
  const users = loadUsers();
  const user = users.find((item) => item.email === normalizedEmail);

  if (!user) {
    throw new Error("Aucun compte ne correspond a cette adresse email.");
  }

  const passwordHash = await hashPassword(password);

  if (passwordHash !== user.passwordHash) {
    throw new Error("Mot de passe incorrect.");
  }

  saveSession(user.id);

  return createSessionUser(user);
}

function saveSession(userId) {
  localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify({
    userId,
    loggedAt: new Date().toISOString()
  }));
}

function createSessionUser(user) {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    organization: user.organization,
    role: user.role
  };
}

async function hashPassword(password) {
  const encoder = new TextEncoder();
  const data = encoder.encode(`omnifi-plus:${password}`);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);

  return Array.from(new Uint8Array(hashBuffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function loadProjects() {
  try {
    return JSON.parse(localStorage.getItem(PROJECT_STORAGE_KEY)) ?? [];
  } catch {
    return [];
  }
}

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function escapeCsv(value) {
  const text = String(value);

  if (text.includes(";") || text.includes("\"") || text.includes("\n")) {
    return `"${text.replaceAll("\"", "\"\"")}"`;
  }

  return text;
}

function getModuleTitle(activeModule) {
  const titles = {
    plan: "Plan et carte",
    equipements: "Equipements",
    calculs: "Calculs radio",
    simulation: "Simulation Fresnel et profil",
    rapports: "Rapports",
    parametres: "Parametres",
    projets: "Projet"
  };

  return titles[activeModule];
}

function getProfileStatusLabel(status, error) {
  if (status === "loading") {
    return "Chargement";
  }

  if (status === "error") {
    return error;
  }

  if (status === "success") {
    return "Disponible";
  }

  return "En attente";
}

function formatLatLng(point) {
  return `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
}

function formatDistance(distanceKm) {
  if (distanceKm < 1) {
    return `${(distanceKm * 1000).toFixed(2)} m`;
  }

  return `${distanceKm.toFixed(5)} km`;
}

function formatDb(value) {
  return `${value.toFixed(1)} dB`;
}

function formatDbm(value) {
  return `${value.toFixed(1)} dBm`;
}

function formatMeters(value) {
  return `${value.toFixed(2)} m`;
}

function formatCapacityMbps(value) {
  return `${value.toFixed(0)} Mbps`;
}

function toRadians(degrees) {
  return degrees * (Math.PI / 180);
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export default App;

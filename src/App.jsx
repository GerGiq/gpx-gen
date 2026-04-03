import React, { useState, useEffect } from "react";
import { MapContainer, TileLayer, Polyline, Marker, useMapEvents, Tooltip } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

if (L?.Icon?.Default) {
  delete L.Icon.Default.prototype._getIconUrl;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl: "https://unpkg.com/leaflet@1.7.1/dist/images/marker-icon-2x.png",
    iconUrl: "https://unpkg.com/leaflet@1.7.1/dist/images/marker-icon.png",
    shadowUrl: "https://unpkg.com/leaflet@1.7.1/dist/images/marker-shadow.png",
  });
}

function ClickHandler({ onAdd }) {
  useMapEvents({ click(e) { onAdd(e.latlng); } });
  return null;
}

function parseCoordsFromText(text) {
  const coords = [];

  // soporta: lat, lon (con o sin espacios)
  const regex = /(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/g;
  let match;

  while ((match = regex.exec(text)) !== null) {
    const lat = parseFloat(match[1]);
    const lon = parseFloat(match[2]);

    if (!isNaN(lat) && !isNaN(lon)) {
      coords.push([lat, lon]);
    }
  }

  // soporta links tipo Google Maps (@lat,lon)
  const regexMaps = /@(-?\d+\.\d+),(-?\d+\.\d+)/g;

  while ((match = regexMaps.exec(text)) !== null) {
    const lat = parseFloat(match[1]);
    const lon = parseFloat(match[2]);

    if (!isNaN(lat) && !isNaN(lon)) {
      coords.push([lat, lon]);
    }
  }

  return coords;
}

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export default function App() {
  const [inputText, setInputText] = useState("");
  const [startFecha, setStartFecha] = useState("");
  const [duracion, setDuracion] = useState("");
  const [gpx, setGpx] = useState("");
  const [path, setPath] = useState([]);
  const [history, setHistory] = useState([]);
  const [distancia, setDistancia] = useState(0);

  const saveHistory = (newPath) => {
    setHistory((prev) => [...prev, path]);
    setPath(newPath);
  };

  const undo = () => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    setPath(last);
    setHistory((prev) => prev.slice(0, -1));
  };

  useEffect(() => {
    const handleKey = (e) => {
      if (e.ctrlKey && e.key === "z") {
        e.preventDefault();
        undo();
      }
    };

    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [history]);

  useEffect(() => {
    let total = 0;
    for (let i = 0; i < path.length - 1; i++) {
      total += haversine(path[i][0], path[i][1], path[i + 1][0], path[i + 1][1]);
    }
    setDistancia(total);
  }, [path]);

  const agregarPunto = (latlng) => saveHistory([...path, [latlng.lat, latlng.lng]]);
  const borrarPunto = (index) => saveHistory(path.filter((_, i) => i !== index));
  const moverPunto = (index, latlng) => {
    const newPath = [...path];
    newPath[index] = [latlng.lat, latlng.lng];
    saveHistory(newPath);
  };

  const importarCoords = () => {
    const parsed = parseCoordsFromText(inputText);
    if (parsed.length === 0) return alert("No se detectaron coordenadas válidas");
    saveHistory(parsed);
  };

  const generar = () => {
    if (!startFecha || path.length < 2 || !duracion) return alert("Faltan datos");

    // soporta segundos o mm:ss
    let totalSegundos = 0;

    if (duracion.includes(":")) {
      const parts = duracion.split(":").map(Number);
      if (parts.length === 2) {
        totalSegundos = parts[0] * 60 + parts[1];
      }
    } else {
      totalSegundos = parseInt(duracion);
    }
    if (isNaN(totalSegundos) || totalSegundos <= 0) return alert("Duración inválida");

    const startTime = new Date(startFecha);

    // calcular distancias por tramo
    let totalDist = 0;
    const segmentos = [];

    for (let i = 0; i < path.length - 1; i++) {
      const d = haversine(path[i][0], path[i][1], path[i + 1][0], path[i + 1][1]);
      segmentos.push(d);
      totalDist += d;
    }

    let currentTime = new Date(startTime);

    let gpxText = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="GPX App">
<trk><trkseg>`;

    for (let i = 0; i < path.length - 1; i++) {
      const p1 = path[i];
      const p2 = path[i + 1];

      const segmentDist = segmentos[i];
      const segmentTime = (segmentDist / totalDist) * totalSegundos;

      const steps = Math.max(1, Math.round(segmentTime));

      for (let j = 0; j < steps; j++) {
        const f = j / steps;

        const lat = p1[0] + (p2[0] - p1[0]) * f;
        const lon = p1[1] + (p2[1] - p1[1]) * f;

        gpxText += `
<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}">`;
        gpxText += `
<time>${currentTime.toISOString()}</time>`;
        gpxText += `
</trkpt>`;

        currentTime = new Date(currentTime.getTime() + 1000);
      }
    }

    // último punto
    const last = path[path.length - 1];
    gpxText += `
<trkpt lat="${last[0]}" lon="${last[1]}">`;
    gpxText += `
<time>${currentTime.toISOString()}</time>`;
    gpxText += `
</trkpt>`;

    gpxText += `
</trkseg></trk></gpx>`;

    setGpx(gpxText);
  };

  const copiar = () => {
    if (!gpx) return;
    navigator.clipboard.writeText(gpx);
    alert("GPX copiado ✔");
  };

  const descargar = () => {
    if (!gpx) return;
    const blob = new Blob([gpx], { type: "application/gpx+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "recorrido.gpx";
    a.click();
    URL.revokeObjectURL(url);
  };

  const limpiar = () => {
    setPath([]);
    setGpx("");
    setHistory([]);
    setDistancia(0);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-100 to-gray-200 p-6">
      <div className="max-w-6xl mx-auto grid md:grid-cols-2 gap-6">

        <div className="bg-white rounded-2xl shadow-xl p-6">
          <h1 className="text-2xl font-bold mb-4">GPX Generator</h1>

          <textarea
            placeholder="Pegá coordenadas o link de Google Maps"
            className="w-full h-28 border rounded-lg p-3 mb-3"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
          />

          <button onClick={importarCoords} className="w-full bg-blue-600 text-white py-2 rounded-lg mb-4">
            Importar coordenadas
          </button>

          <input type="datetime-local" className="w-full border rounded p-2 mb-2" value={startFecha} onChange={(e) => setStartFecha(e.target.value)} />
          <input type="text" placeholder="Duración" className="w-full border rounded p-2 mb-4" value={duracion} onChange={(e) => setDuracion(e.target.value)} />

          <button onClick={generar} className="w-full bg-black text-white py-2 rounded-lg mb-4">
            Generar GPX
          </button>

          <div className="grid grid-cols-3 gap-2 mb-4">
            <button onClick={copiar} className="bg-green-600 text-white py-2 rounded">Copiar</button>
            <button onClick={descargar} className="bg-purple-600 text-white py-2 rounded">Descargar</button>
            <button onClick={limpiar} className="bg-red-600 text-white py-2 rounded">Limpiar</button>
          </div>

          <div className="text-sm text-gray-600">
            Distancia total: <strong>{(distancia / 1000).toFixed(2)} km</strong>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-xl overflow-hidden">
          <MapContainer center={path[0] || [0, 0]} zoom={2} style={{ height: "400px" }}>
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <ClickHandler onAdd={agregarPunto} />

            {path.length > 0 && <Polyline positions={path} />}

            {path.map((p, i) => (
              <Marker
                key={i}
                position={p}
                draggable
                eventHandlers={{
                  dragend: (e) => moverPunto(i, e.target.getLatLng()),
                  contextmenu: () => borrarPunto(i)
                }}
              >
                <Tooltip permanent direction="top" offset={[0, -10]}>
                  {i + 1}
                </Tooltip>
              </Marker>
            ))}
          </MapContainer>

          <div className="p-4 text-sm text-gray-600 border-t bg-gray-50">
            <p><strong>Cómo usar:</strong></p>
            <ul className="list-disc ml-5 mt-2 space-y-1">
              <li>Click en el mapa para agregar puntos</li>
              <li>Arrastrar puntos para moverlos</li>
              <li>Click derecho para borrar</li>
              <li>Ctrl + Z para deshacer</li>
              <li>Importar coordenadas desde texto o Google Maps</li>
            </ul>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto mt-6 bg-white rounded-2xl shadow-xl p-4">
        <pre className="text-xs bg-gray-100 p-3 rounded overflow-auto max-h-60">{gpx}</pre>
      </div>
    </div>
  );
}

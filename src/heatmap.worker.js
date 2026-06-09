/**
 * Omnifi Plus — Heatmap Web Worker
 * Offloads heavy radial-grid + propagation calculations to a background thread.
 * Receives elevation data + parameters, returns fully computed heatmap cells.
 */

/* ───────── MCS Table (802.11ac / airMAX style) ───────── */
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

function mcsLookup(snrDb) {
    let best = MCS_TABLE[0];
    for (const entry of MCS_TABLE) {
        if (snrDb >= entry.minSnrDb) {
            best = entry;
        }
    }
    return best;
}

function estimateCapacityMbpsMcs(snrDb, channelWidthMhz = 40) {
    const mcs = mcsLookup(snrDb);
    return mcs.spectralEff * Math.max(channelWidthMhz, 1) * 0.82;
}

/* ───────── Realistic Antenna Pattern (strictly directional sector) ───────── */
function antennaPatternGainDb(beamwidthDeg, offAxisDeg) {
    const safeBeamwidth = Math.max(beamwidthDeg, 3);
    const absAngle = Math.min(Math.abs(offAxisDeg % 360), 180);

    // Cut off side lobes heavily so visual mapping represents a clean sector/beam
    if (absAngle > safeBeamwidth * 1.2) {
        return -100;
    }

    const n = Math.log(2) / Math.log(1 / Math.cos(toRad(safeBeamwidth / 2)));
    const cosTheta = Math.cos(toRad(absAngle));
    return cosTheta > 0 ? 10 * Math.log10(Math.pow(cosTheta, n)) : -100;
}

/* ───────── ITU-R P.526: Deygout Multi-Knife-Edge Diffraction ───────── */
function calculateDeygoutDiffractionDb({
    surfaceDistanceKm,
    frequencyMhz,
    samples,
    antennaHeightA,
    antennaHeightB,
    kFactor
}) {
    if (samples.length < 3 || surfaceDistanceKm <= 0) return 0;

    const startM = samples[0].elevationM + antennaHeightA;
    const endM = samples[samples.length - 1].elevationM + antennaHeightB;
    const fGhz = frequencyMhz / 1000;

    // Find principal obstacle (highest v-parameter)
    let mainIdx = -1;
    let mainV = -Infinity;
    for (let i = 1; i < samples.length - 1; i++) {
        const v = computeVParameter(samples, i, startM, endM, surfaceDistanceKm, fGhz, kFactor);
        if (v > mainV) {
            mainV = v;
            mainIdx = i;
        }
    }

    if (mainIdx < 0 || mainV <= -0.78) return 0;

    const mainLoss = knifeEdgeLoss(mainV);

    // Deygout secondary: find obstacle between Tx and main obstacle
    let secondaryLoss1 = 0;
    if (mainIdx > 1) {
        const subSamples = samples.slice(0, mainIdx + 1);
        const subDist = samples[mainIdx].distanceKm;
        let secV = -Infinity;
        for (let i = 1; i < subSamples.length - 1; i++) {
            const v = computeVParameter(subSamples, i, startM, samples[mainIdx].elevationM, subDist, fGhz, kFactor);
            secV = Math.max(secV, v);
        }
        if (secV > -0.78) {
            secondaryLoss1 = knifeEdgeLoss(secV);
        }
    }

    // Deygout secondary: find obstacle between main obstacle and Rx
    let secondaryLoss2 = 0;
    if (mainIdx < samples.length - 2) {
        const subSamples = samples.slice(mainIdx);
        const subDistTotal = surfaceDistanceKm - samples[mainIdx].distanceKm;
        // Remap distances relative to main obstacle
        const remapped = subSamples.map((s, i) => ({
            ...s,
            distanceKm: s.distanceKm - samples[mainIdx].distanceKm
        }));
        let secV = -Infinity;
        for (let i = 1; i < remapped.length - 1; i++) {
            const v = computeVParameter(remapped, i, samples[mainIdx].elevationM, endM, subDistTotal, fGhz, kFactor);
            secV = Math.max(secV, v);
        }
        if (secV > -0.78) {
            secondaryLoss2 = knifeEdgeLoss(secV);
        }
    }

    return mainLoss + secondaryLoss1 + secondaryLoss2;
}

function computeVParameter(samples, idx, startM, endM, totalDist, fGhz, kFactor) {
    const pt = samples[idx];
    const d1 = pt.distanceKm;
    const d2 = Math.max(totalDist - d1, 0.001);
    const ratio = totalDist > 0 ? d1 / totalDist : 0;
    const losM = startM + (endM - startM) * ratio;
    const bulge = (d1 * d2) / (12.75 * Math.max(kFactor, 0.8));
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

/* ───────── ITU-R P.530: Multipath Fade Margin ───────── */
function calculateMultipathFadeDb(distanceKm, frequencyGhz, pathInclinationMrad, kFactor) {
    // Geoclimatic factor for average continental climate (ITU-R P.530-17)
    // K_cl ≈ 5e-7 for average continental, higher for coastal
    const kCl = 5e-7;
    // Path inclination factor
    const epsP = Math.max(Math.abs(pathInclinationMrad), 0.001);
    // Percentage of time fade depth is exceeded (for 99.99% availability we solve for 0.01%)
    // p_0 = K * d^3.2 * (1 + eps_p)^-0.97 * f^0.93 * 10^(-0.00076*h_L)
    // We use a simplified version suitable for troposphere
    const p0 = kCl * Math.pow(Math.max(distanceKm, 0.1), 3.2) *
        Math.pow(1 + epsP, -0.97) *
        Math.pow(Math.max(frequencyGhz, 0.1), 0.93);
    // Flat fade margin A exceeded for p0% of time:
    // A (dB) = -10 log10(p0)  (simplified)
    // We return the additional fade that should be considered
    const fadeDb = Math.max(0, -10 * Math.log10(Math.max(p0, 1e-12)));
    // Cap at a reasonable value (most links < 15 dB multipath fade)
    return Math.min(fadeDb, 25);
}

function getPathInclinationMrad(samples, antennaHeightA, antennaHeightB) {
    if (samples.length < 2) return 0;
    const hA = samples[0].elevationM + antennaHeightA;
    const hB = samples[samples.length - 1].elevationM + antennaHeightB;
    const totalDist = samples[samples.length - 1].distanceKm;
    if (totalDist <= 0) return 0;
    return Math.abs(hB - hA) / (totalDist * 1000) * 1000; // mrad
}

/* ───────── ITU-R P.530: Availability from multipath ───────── */
function estimateAvailabilityP530(distanceKm, frequencyGhz, fademarginDb, pathInclinationMrad) {
    // Outage probability ≈ p0 * 10^(-fadeMargin/10)
    const kCl = 5e-7;
    const epsP = Math.max(Math.abs(pathInclinationMrad), 0.001);
    const p0 = kCl * Math.pow(Math.max(distanceKm, 0.1), 3.2) *
        Math.pow(1 + epsP, -0.97) *
        Math.pow(Math.max(frequencyGhz, 0.1), 0.93);
    const outageFraction = p0 * Math.pow(10, -fademarginDb / 10);
    return Math.min(100, Math.max(0, 100 * (1 - outageFraction)));
}

/* ───────── Coverage color helpers ───────── */
function getCoverageColorFromMargin(marginDb) {
    const score = clamp((marginDb + 12) / 36, 0, 1);
    if (score < 0.2) return "#60a5fa";
    if (score < 0.4) return "#22d3ee";
    if (score < 0.6) return "#22c55e";
    if (score < 0.8) return "#fde047";
    if (score < 0.92) return "#fb923c";
    return "#ef4444";
}

function getCoverageOpacity(distanceIndex, distanceSteps, marginDb) {
    if (marginDb < -10) return 0;
    return 0.16 + ((distanceIndex + 1) / distanceSteps) * 0.26;
}

function getHeatmapIntensityFromMargin(marginDb) {
    return clamp((marginDb + 12) / 36, 0, 1);
}

/* ───────── Radial Grid Builder ───────── */
function buildRadialGrid(center, maxDistanceKm, bearingSteps, distanceSteps) {
    const rays = [];
    const stepDistanceKm = maxDistanceKm / distanceSteps;

    for (let bi = 0; bi < bearingSteps; bi++) {
        const bStart = (bi / bearingSteps) * 360;
        const bEnd = ((bi + 1) / bearingSteps) * 360;
        const samples = [];

        for (let di = 0; di <= distanceSteps; di++) {
            const distKm = stepDistanceKm * di;
            const pStart = projectPoint(center, distKm, bStart);
            const pEnd = projectPoint(center, distKm, bEnd);
            const mid = projectPoint(center, distKm, (bStart + bEnd) / 2);

            samples.push({
                distanceKm: distKm,
                lat: mid.lat,
                lng: mid.lng,
                latStart: pStart.lat,
                lngStart: pStart.lng,
                latEnd: pEnd.lat,
                lngEnd: pEnd.lng
            });
        }
        rays.push({ bearingStartDeg: bStart, bearingEndDeg: bEnd, samples });
    }
    return rays;
}

/* ───────── Geo Helpers ───────── */
function projectPoint(origin, distanceKm, bearingDeg) {
    const R = 6371;
    const d = distanceKm / R;
    const b = toRad(bearingDeg);
    const lat1 = toRad(origin.lat);
    const lng1 = toRad(origin.lng);
    const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b));
    const lng2 = lng1 + Math.atan2(
        Math.sin(b) * Math.sin(d) * Math.cos(lat1),
        Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)
    );
    return { lat: lat2 * (180 / Math.PI), lng: lng2 * (180 / Math.PI) };
}

function getBearingDeg(from, to) {
    const lat1 = toRad(from.lat), lat2 = toRad(to.lat);
    const dLng = toRad(to.lng - from.lng);
    const y = Math.sin(dLng) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

function getSmallestAngularDeltaDeg(a, b) {
    const raw = Math.abs(a - b) % 360;
    return raw > 180 ? 360 - raw : raw;
}

function toRad(deg) { return deg * (Math.PI / 180); }
function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }

/* ───────── FSPL ───────── */
function calculateFsplDb(distanceKm, frequencyMhz) {
    return 32.44 + 20 * Math.log10(Math.max(distanceKm, 0.001)) + 20 * Math.log10(frequencyMhz);
}

/* ───────── Main Worker Message Handler ───────── */
self.onmessage = function (event) {
    const {
        center,
        profileA,
        profileB,
        pointB,
        clients,
        linkSettings,
        maxDistanceKm,
        bearingSteps,
        distanceSteps,
        elevations, // flat array of elevation values for the entire grid
        useFallback,  // if true, skip terrain-aware calculations
        explicitAzimuthDeg,
        explicitBeamwidthDeg
    } = event.data;

    const radialGrid = buildRadialGrid(
        center,
        clamp(maxDistanceKm * 1.3, 2, 40),
        bearingSteps,
        distanceSteps
    );

    const frequencyMhz = (profileA.frequencyMhz + profileB.frequencyMhz) / 2;
    const frequencyGhz = frequencyMhz / 1000;

    // Effective noise floor
    const worstChWidthMhz = Math.max(profileA.channelWidthMhz, profileB.channelWidthMhz, 1);
    const thermalNoise = -174 + 10 * Math.log10(worstChWidthMhz * 1e6) + linkSettings.receiverNoiseFigureDb;
    const effectiveNoiseFloorDbm = Math.max(linkSettings.noiseFloorDbm, thermalNoise);

    // Boresight bearing
    let boresightBearingDeg = 0;
    if (explicitAzimuthDeg !== undefined && explicitAzimuthDeg !== null) {
        boresightBearingDeg = explicitAzimuthDeg;
    } else if (pointB) {
        boresightBearingDeg = getBearingDeg(center, pointB);
    } else if (clients && clients.length > 0) {
        const vecs = clients.map(c => {
            const b = getBearingDeg(center, c.position);
            return { x: Math.cos(toRad(b)), y: Math.sin(toRad(b)) };
        });
        const ax = vecs.reduce((s, v) => s + v.x, 0) / vecs.length;
        const ay = vecs.reduce((s, v) => s + v.y, 0) / vecs.length;
        boresightBearingDeg = (Math.atan2(ay, ax) * 180 / Math.PI + 360) % 360;
    }

    // Assign elevations to grid
    let elevIdx = 0;
    const terrainRays = radialGrid.map(ray => {
        const enriched = ray.samples.map(s => ({
            ...s,
            elevationM: (elevations && elevIdx < elevations.length) ? elevations[elevIdx++] : 0
        }));
        return { ...ray, samples: enriched };
    });

    const txBaseElevM = terrainRays[0]?.samples[0]?.elevationM ?? 0;
    const txHeightM = txBaseElevM + linkSettings.antennaHeightA;
    // Heatmap assumes a typical client receiver height (2m) to show realistic ground coverage, 
    // instead of the relay tower height which shoots over obstacles.
    const rxHeightM = 2.0;

    // ── Generate Bounding Box & Canvas ──
    const R_EARTH = 6371;
    const safeMaxDist = clamp(maxDistanceKm * 1.3, 2, 40);
    const dLat = (safeMaxDist / R_EARTH) * (180 / Math.PI);
    const dLng = (safeMaxDist / R_EARTH) * (180 / Math.PI) / Math.cos(center.lat * Math.PI / 180);

    const bbox = {
        minLat: center.lat - dLat,
        maxLat: center.lat + dLat,
        minLng: center.lng - dLng,
        maxLng: center.lng + dLng
    };

    const CANVAS_SIZE = 1200;
    const offscreen = new OffscreenCanvas(CANVAS_SIZE, CANVAS_SIZE);
    const ctx = offscreen.getContext("2d", { willReadFrequently: true });
    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    function lngLatToXY(lng, lat) {
        const x = ((lng - bbox.minLng) / (bbox.maxLng - bbox.minLng)) * CANVAS_SIZE;
        const y = ((bbox.maxLat - lat) / (bbox.maxLat - bbox.minLat)) * CANVAS_SIZE;
        return { x, y };
    }

    /* ── Function to map hex + opacity -> rgba ── */
    function hexToRgba(hex, opacity) {
        let r = 0, g = 0, b = 0;
        if (hex.length === 7) {
            r = parseInt(hex.slice(1, 3), 16);
            g = parseInt(hex.slice(3, 5), 16);
            b = parseInt(hex.slice(5, 7), 16);
        }
        return `rgba(${r}, ${g}, ${b}, ${opacity})`;
    }

    for (let ri = 0; ri < terrainRays.length; ri++) {
        const ray = terrainRays[ri];

        for (let si = 1; si < ray.samples.length; si++) {
            const sample = ray.samples[si];
            const prev = ray.samples[si - 1];
            const pathSamples = ray.samples.slice(0, si + 1);

            let terrainPenaltyDb = 0;
            if (!useFallback && pathSamples.length >= 2) {
                const target = pathSamples[pathSamples.length - 1];
                const rxTop = target.elevationM + rxHeightM;
                let maxDeficit = 0;
                for (let k = 1; k < pathSamples.length - 1; k++) {
                    const pt = pathSamples[k];
                    const ratio = target.distanceKm > 0 ? pt.distanceKm / target.distanceKm : 0;
                    const losH = txHeightM + (rxTop - txHeightM) * ratio;
                    maxDeficit = Math.max(maxDeficit, pt.elevationM - losH);
                }
                if (maxDeficit > 0) terrainPenaltyDb = maxDeficit * 2.0;
            }

            let diffractionLossDb = 0;
            if (!useFallback) {
                diffractionLossDb = calculateDeygoutDiffractionDb({
                    surfaceDistanceKm: sample.distanceKm,
                    frequencyMhz,
                    samples: pathSamples.map(s => ({ distanceKm: s.distanceKm, elevationM: s.elevationM })),
                    antennaHeightA: linkSettings.antennaHeightA,
                    antennaHeightB: linkSettings.antennaHeightB,
                    kFactor: linkSettings.earthCurvatureKFactor
                });
            }

            const targetBearing = getBearingDeg(center, { lat: sample.lat, lng: sample.lng });
            const offAxisDeg = getSmallestAngularDeltaDeg(boresightBearingDeg, targetBearing);
            const activeBeamwidth = (explicitBeamwidthDeg !== undefined && explicitBeamwidthDeg !== null) ? explicitBeamwidthDeg : profileA.beamwidthDeg;
            const txPatternGainDb = antennaPatternGainDb(activeBeamwidth, offAxisDeg);
            const fsplDb = calculateFsplDb(sample.distanceKm, frequencyMhz);
            const rainLossDb = linkSettings.rainLossDbPerKm * sample.distanceKm * (linkSettings.rainRateMmH / 25);

            const eirpDbm = profileA.transmitPowerDbm + profileA.antennaGainDbi;
            const rssiDbm = eirpDbm + txPatternGainDb + profileB.antennaGainDbi - fsplDb - linkSettings.systemLossDb - rainLossDb - diffractionLossDb;
            const marginDb = rssiDbm - profileB.receiverSensitivityDbm - terrainPenaltyDb;
            const snrDb = rssiDbm - effectiveNoiseFloorDbm - terrainPenaltyDb;

            let multipathFadeDb = 0;
            if (sample.distanceKm > 0.5) {
                const pathIncl = !useFallback ? getPathInclinationMrad(pathSamples, linkSettings.antennaHeightA, linkSettings.antennaHeightB) : 1;
                multipathFadeDb = calculateMultipathFadeDb(sample.distanceKm, frequencyGhz, pathIncl, linkSettings.earthCurvatureKFactor);
            }

            const effectiveMarginDb = marginDb - multipathFadeDb * 0.15;
            if (effectiveMarginDb < -10) continue;

            const hexColor = getCoverageColorFromMargin(effectiveMarginDb);
            const fillOpacity = getCoverageOpacity(si - 1, distanceSteps, effectiveMarginDb);

            // Draw polygon to canvas directly!
            const p1 = lngLatToXY(prev.lngStart, prev.latStart);
            const p2 = lngLatToXY(prev.lngEnd, prev.latEnd);
            const p3 = lngLatToXY(sample.lngEnd, sample.latEnd);
            const p4 = lngLatToXY(sample.lngStart, sample.latStart);

            ctx.fillStyle = hexToRgba(hexColor, fillOpacity);
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.lineTo(p3.x, p3.y);
            ctx.lineTo(p4.x, p4.y);
            ctx.closePath();
            ctx.fill();

            // To avoid subpixel moire patterns/gaps, optionally stroke with a faint opacity:
            ctx.strokeStyle = hexToRgba(hexColor, fillOpacity * 0.5);
            ctx.lineWidth = 1;
            ctx.stroke();
        }
    }

    offscreen.convertToBlob({ type: "image/png" }).then(blob => {
        const imageUrl = URL.createObjectURL(blob);
        const mapCoordinates = [
            [bbox.minLng, bbox.maxLat], // Top-Left
            [bbox.maxLng, bbox.maxLat], // Top-Right
            [bbox.maxLng, bbox.minLat], // Bottom-Right
            [bbox.minLng, bbox.minLat]  // Bottom-Left
        ];
        self.postMessage({ type: 'success', imageUrl, mapCoordinates });
    }).catch(err => {
        self.postMessage({ type: 'error', message: err.message });
    });
};

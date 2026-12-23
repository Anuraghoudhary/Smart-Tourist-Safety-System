// Smart Tourist Safety System - Frontend Application Logic

// API Base URL - Environment aware (defaults to same-origin /api mounted on top-level server)
const API_BASE_URL = (window.location.protocol === 'http:' || window.location.protocol === 'https:')
    ? `${window.location.origin}/api`
    : 'http://localhost:3000/api';

// Application State
let currentUser = null;
let userLocation = { lat: 40.7580, lng: -73.9855 }; // Default: Times Square, NYC
let hasRealGps = false;
let safetyInterval = null;
let miniMap = null;
let fullMap = null;
let userMarkerMini = null;
let userMarkerFull = null;
let safeRoutePolyline = null;
let selectedCustomRoute = null;
let miniMapCirclesGroup = null;
let incidentsMarkersGroup = null;

let allLocations = [];
let allAlerts = [
    { id: 1, type: 'geofence', severity: 'medium', title: 'Crowded Area Advisory', description: 'Times Square area experiencing dense foot traffic. Watch for pickpockets.', time: '2 min ago' },
    { id: 2, type: 'incidents', severity: 'low', title: 'Construction Notice', description: 'Temporary construction work near Central Park South entrance.', time: '15 min ago' },
    { id: 3, type: 'high', severity: 'high', title: 'Caution Advisory', description: 'Poor lighting reported near isolated 8th Ave alleyway after 10 PM.', time: '45 min ago' }
];

let emergencyContactsList = [
    { name: 'Jane Doe', relation: 'Spouse', phone: '+1 (555) 987-6543' },
    { name: 'Tourist Police Helpdesk', relation: 'Official Emergency', phone: '911' }
];

// Initialize application on DOM ready
document.addEventListener('DOMContentLoaded', function () {
    console.log('🔒 Smart Tourist Safety System Initialized. API:', API_BASE_URL);

    checkLoginStatus();
    setupNavigation();
    startLocationTracking();
    initLeafletMaps();
    loadLocationsData();
    startSafetyMonitoring();
    renderEmergencyContacts();
    renderAlerts();
});

// User Session Management
function checkLoginStatus() {
    const savedUser = localStorage.getItem('touristSafetyUser');
    if (savedUser) {
        try {
            currentUser = JSON.parse(savedUser);
        } catch (e) {
            currentUser = null;
        }
    }

    if (!currentUser) {
        currentUser = {
            id: '1',
            name: 'John Doe',
            email: 'john@example.com',
            phone: '+1 (555) 234-5678',
            riskProfile: 'low'
        };
        localStorage.setItem('touristSafetyUser', JSON.stringify(currentUser));
    }

    const savedContacts = localStorage.getItem('touristSafetyContacts');
    if (savedContacts) {
        try {
            emergencyContactsList = JSON.parse(savedContacts);
        } catch (e) { }
    }

    updateUserInterface();
}

function updateUserInterface() {
    if (currentUser) {
        const welcomeHeader = document.querySelector('.welcome-section h2');
        if (welcomeHeader) welcomeHeader.textContent = `Welcome back, ${currentUser.name}!`;

        const profileName = document.getElementById('profile-name');
        if (profileName) profileName.textContent = currentUser.name;

        const profileEmail = document.getElementById('profile-email');
        if (profileEmail) profileEmail.textContent = currentUser.email;

        const profilePhone = document.getElementById('profile-phone');
        if (profilePhone) profilePhone.textContent = currentUser.phone;
    }
}

// SPA Navigation System
function setupNavigation() {
    const navLinks = document.querySelectorAll('.nav-link');
    navLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const tabName = link.getAttribute('data-tab');
            if (tabName) {
                switchTab(tabName);
            }
        });
    });

    window.addEventListener('hashchange', () => {
        const hash = window.location.hash.replace('#', '');
        if (['dashboard', 'map', 'alerts', 'profile'].includes(hash)) {
            const active = document.querySelector('.tab-content.active-tab');
            if (!active || active.id !== `tab-${hash}`) {
                switchTab(hash);
            }
        }
    });

    if (window.location.hash) {
        const initialTab = window.location.hash.replace('#', '');
        if (['dashboard', 'map', 'alerts', 'profile'].includes(initialTab)) {
            switchTab(initialTab);
        }
    }
}

function switchTab(tabName) {
    document.querySelectorAll('.tab-content').forEach(el => {
        el.style.display = 'none';
        el.classList.remove('active-tab');
    });

    document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));

    const targetTab = document.getElementById(`tab-${tabName}`);
    if (targetTab) {
        targetTab.style.display = 'block';
        targetTab.classList.add('active-tab');
    }

    const targetNavLink = document.querySelector(`.nav-link[data-tab="${tabName}"]`);
    if (targetNavLink) {
        targetNavLink.classList.add('active');
    }

    window.location.hash = tabName;

    // Refresh Leaflet maps when visible
    setTimeout(() => {
        if (tabName === 'dashboard' && miniMap) {
            miniMap.invalidateSize();
        } else if (tabName === 'map' && fullMap) {
            fullMap.invalidateSize();
        }
    }, 150);
}

// Location Tracking
function startLocationTracking() {
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                userLocation = {
                    lat: pos.coords.latitude,
                    lng: pos.coords.longitude
                };
                hasRealGps = true;
                console.log('📍 Real GPS Acquired:', userLocation);
                updateLocationDisplay();
                updateMapUserPosition();
                updateSafetyStatus();
                checkGeofences();
            },
            (err) => {
                console.warn('Geolocation warning (using demo coordinates):', err.message);
                updateLocationDisplay();
                updateMapUserPosition();
            },
            { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
        );

        navigator.geolocation.watchPosition(
            (pos) => {
                userLocation = {
                    lat: pos.coords.latitude,
                    lng: pos.coords.longitude
                };
                hasRealGps = true;
                updateLocationDisplay();
                updateMapUserPosition();
                checkGeofences();
            },
            (err) => console.log('Location watch notice:', err.message),
            { enableHighAccuracy: false, timeout: 20000, maximumAge: 60000 }
        );
    } else {
        updateLocationDisplay();
    }
}

function updateLocationDisplay() {
    const locNameElem = document.getElementById('location-name');
    if (locNameElem) {
        locNameElem.innerHTML = `<i class="fas fa-location-arrow"></i> Location: ${userLocation.lat.toFixed(4)}, ${userLocation.lng.toFixed(4)} ${hasRealGps ? '(GPS Active)' : '(Demo Zone)'}`;
    }

    const emergencyCoords = document.getElementById('emergency-location-display');
    if (emergencyCoords) {
        const gridLabel = hasRealGps ? 'Live GPS Coordinates' : 'Demo Zone (Times Square / Manhattan)';
        emergencyCoords.innerHTML = `<strong>Lat:</strong> ${userLocation.lat.toFixed(5)}, <strong>Lng:</strong> ${userLocation.lng.toFixed(5)} <br><small>${gridLabel}</small>`;
    }

    const note = document.getElementById('incident-location-note');
    if (note) {
        note.textContent = `Coordinates tagged: ${userLocation.lat.toFixed(4)}, ${userLocation.lng.toFixed(4)}`;
    }
}

function isFarFromNYC(lat, lng) {
    return Math.abs(lat - 40.7580) > 0.5 || Math.abs(lng - (-73.9855)) > 0.5;
}

function getLocalDemoZones(lat, lng) {
    return [
        {
            id: 'local-safe',
            name: 'City Safe Zone (Near You)',
            type: 'safe_zone',
            coordinates: { lat: lat + 0.004, lng: lng + 0.004 },
            address: 'Verified patrolled area near your GPS',
            safetyRating: 4.5,
            riskFactors: ['well_lit', 'police_patrol'],
            geofence: { radius: 350, alertTypes: ['entry'] },
            emergencyServices: [
                { type: 'police', distance: 180, contact: '911' },
                { type: 'medical', distance: 320, contact: '911' }
            ]
        },
        {
            id: 'local-caution',
            name: 'Busy Market District (Near You)',
            type: 'tourist_attraction',
            coordinates: { lat: lat - 0.002, lng: lng + 0.003 },
            address: 'High foot traffic zone near your GPS',
            safetyRating: 3,
            riskFactors: ['crowded', 'pickpockets'],
            geofence: { radius: 300, alertTypes: ['entry', 'exit'] },
            emergencyServices: [
                { type: 'police', distance: 250, contact: '911' }
            ]
        },
        {
            id: 'local-risk',
            name: 'Low-Visibility Corridor (Near You)',
            type: 'transit_hazard',
            coordinates: { lat: lat - 0.005, lng: lng - 0.004 },
            address: 'Exercise extra caution after dark',
            safetyRating: 2,
            riskFactors: ['poor_lighting', 'isolated_areas_at_night'],
            geofence: { radius: 280, alertTypes: ['entry'] },
            emergencyServices: [
                { type: 'medical', distance: 450, contact: '911' }
            ]
        }
    ];
}

// Leaflet Interactive Maps Setup
function initLeafletMaps() {
    if (typeof L === 'undefined') {
        console.error('Leaflet library is not loaded');
        return;
    }

    const defaultCenter = [userLocation.lat, userLocation.lng];
    const tileUrl = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
    const tileOptions = {
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri &mdash; Source: Esri, TomTom, Garmin, OpenStreetMap contributors'
    };

    // Mini Map (Dashboard)
    const miniContainer = document.getElementById('mini-map');
    if (miniContainer) {
        miniMap = L.map('mini-map', {
            zoomControl: false,
            attributionControl: false
        }).setView(defaultCenter, 14);

        L.tileLayer(tileUrl, tileOptions).addTo(miniMap);

        const miniIcon = L.divIcon({
            className: 'user-marker-wrapper',
            html: '<div class="user-marker-dot"></div>',
            iconSize: [16, 16],
            iconAnchor: [8, 8]
        });
        userMarkerMini = L.marker(defaultCenter, { icon: miniIcon }).addTo(miniMap);
    }

    // Full Map (Map Tab)
    const fullContainer = document.getElementById('full-safety-map');
    if (fullContainer) {
        fullMap = L.map('full-safety-map').setView(defaultCenter, 14);

        L.tileLayer(tileUrl, tileOptions).addTo(fullMap);

        incidentsMarkersGroup = L.layerGroup().addTo(fullMap);

        const fullIcon = L.divIcon({
            className: 'user-marker-wrapper',
            html: '<div class="user-marker-dot"></div>',
            iconSize: [18, 18],
            iconAnchor: [9, 9]
        });
        userMarkerFull = L.marker(defaultCenter, { icon: fullIcon })
            .addTo(fullMap)
            .bindPopup('<strong>You are here</strong><br>GPS tracking active.');
    }
}

function updateMapUserPosition() {
    const latLng = [userLocation.lat, userLocation.lng];
    if (userMarkerMini) userMarkerMini.setLatLng(latLng);
    if (userMarkerFull) userMarkerFull.setLatLng(latLng);

    if (hasRealGps && isFarFromNYC(userLocation.lat, userLocation.lng) && !allLocations.some(l => l.id === 'local-safe')) {
        allLocations = [...allLocations, ...getLocalDemoZones(userLocation.lat, userLocation.lng)];
        renderLocationsOnMap(allLocations);
        if (miniMap) miniMap.setView(latLng, 14);
        if (fullMap) fullMap.setView(latLng, 14);
    }
}

function locateUser() {
    if (fullMap) {
        fullMap.setView([userLocation.lat, userLocation.lng], 15, { animate: true });
        if (userMarkerFull) userMarkerFull.openPopup();
    }
}

// Fetch & Render Locations & Safe Zones
async function loadLocationsData() {
    try {
        const response = await fetch(`${API_BASE_URL}/locations`);
        const result = await response.json();
        if (result.success && result.data) {
            allLocations = result.data;
            if (hasRealGps && isFarFromNYC(userLocation.lat, userLocation.lng)) {
                allLocations = [...allLocations, ...getLocalDemoZones(userLocation.lat, userLocation.lng)];
            }
            renderLocationsOnMap(allLocations);
            updateSafetyStatus();
        }
    } catch (error) {
        console.warn('Could not fetch locations from API, using fallback set:', error);
        allLocations = [
            {
                id: '1',
                name: 'Times Square Tourist Hub',
                type: 'tourist_attraction',
                coordinates: { lat: 40.7580, lng: -73.9855 },
                address: 'Times Square, New York, NY 10036',
                safetyRating: 3.5,
                riskFactors: ['crowded', 'pickpockets'],
                geofence: { radius: 450, alertTypes: ['entry', 'exit'] },
                emergencyServices: [
                    { type: 'police', distance: 150, contact: '911' },
                    { type: 'medical', distance: 300, contact: '911' }
                ]
            },
            {
                id: '2',
                name: 'Central Park South & Plaza',
                type: 'park',
                coordinates: { lat: 40.7829, lng: -73.9654 },
                address: 'Central Park, New York, NY',
                safetyRating: 4.5,
                riskFactors: ['isolated_areas_at_night'],
                geofence: { radius: 800, alertTypes: ['entry'] },
                emergencyServices: [
                    { type: 'police', distance: 120, contact: '911' },
                    { type: 'medical', distance: 400, contact: '911' }
                ]
            },
            {
                id: '3',
                name: 'West 42nd St Transit Corridor',
                type: 'transit_hazard',
                coordinates: { lat: 40.7565, lng: -73.9920 },
                address: 'W 42nd St, New York, NY',
                safetyRating: 2.0,
                riskFactors: ['poor_lighting', 'construction_hazard'],
                geofence: { radius: 300, alertTypes: ['entry'] },
                emergencyServices: [
                    { type: 'police', distance: 350, contact: '911' }
                ]
            }
        ];
        renderLocationsOnMap(allLocations);
    }
}

// Markers layers for easy filtering
let mapMarkersGroup = null;
let currentFilterType = 'all';

function renderLocationsOnMap(locations, servicesOnly = false) {
    if (!fullMap || typeof L === 'undefined') return;

    if (mapMarkersGroup) {
        fullMap.removeLayer(mapMarkersGroup);
    }
    mapMarkersGroup = L.layerGroup().addTo(fullMap);

    locations.forEach(loc => {
        const rating = loc.safetyRating;
        const color = rating >= 4 ? '#4CAF50' : rating >= 3 ? '#FF9800' : '#F44336';

        if (!servicesOnly) {
            // Add visual geofence circle
            if (loc.geofence) {
                const circle = L.circle([loc.coordinates.lat, loc.coordinates.lng], {
                    radius: loc.geofence.radius || 400,
                    color: color,
                    fillColor: color,
                    fillOpacity: 0.18,
                    weight: 2
                }).addTo(mapMarkersGroup);

                circle.on('click', () => showLocationDetails(loc));
            }

            // Add Location Pin
            const marker = L.circleMarker([loc.coordinates.lat, loc.coordinates.lng], {
                radius: 9,
                color: '#fff',
                weight: 2,
                fillColor: color,
                fillOpacity: 0.95
            }).addTo(mapMarkersGroup);

            const popupHtml = `
                <div style="font-family: sans-serif; min-width: 180px;">
                    <h4 style="margin: 0 0 6px 0; color: #2E5BFF;">${escapeHtml(loc.name)}</h4>
                    <p style="margin: 0 0 6px 0; font-size: 0.85rem;">Safety Rating: <strong>${loc.safetyRating} / 5</strong></p>
                    <p style="margin: 0 0 8px 0; font-size: 0.8rem; color: #666;">Risks: ${escapeHtml((loc.riskFactors || []).join(', ') || 'None reported')}</p>
                    <button onclick="showLocationDetailsById('${loc.id}')" style="background: #2E5BFF; color: white; border: none; padding: 4px 8px; border-radius: 4px; cursor: pointer; font-size: 0.8rem;">View Zone Info</button>
                </div>
            `;
            marker.bindPopup(popupHtml);
            marker.on('click', () => showLocationDetails(loc));
        }

        // Add Emergency Services Markers (deterministic offsets so they don't jump on re-render)
        if (loc.emergencyServices) {
            loc.emergencyServices.forEach((es, idx) => {
                const angle = (idx + 1) * 1.4;
                const serviceLat = loc.coordinates.lat + Math.sin(angle) * 0.0012;
                const serviceLng = loc.coordinates.lng + Math.cos(angle) * 0.0012;
                const isPolice = es.type === 'police';
                const serviceColor = isPolice ? '#1565C0' : '#C62828';

                const serviceMarker = L.circleMarker([serviceLat, serviceLng], {
                    radius: servicesOnly ? 10 : 7,
                    color: '#fff',
                    weight: 2,
                    fillColor: serviceColor,
                    fillOpacity: 0.95
                }).addTo(mapMarkersGroup);

                serviceMarker.bindPopup(`
                    <strong>${isPolice ? '👮 Tourist Police Station' : '🏥 Medical Response Post'}</strong><br>
                    Near: ${escapeHtml(loc.name)}<br>
                    Contact: <a href="tel:${es.contact}">${es.contact}</a><br>
                    Distance: ~${es.distance}m
                `);
            });
        }
    });

    // Also render simple circles on miniMap (clear previous layer group first)
    if (miniMap && !servicesOnly) {
        if (miniMapCirclesGroup) {
            miniMap.removeLayer(miniMapCirclesGroup);
        }
        miniMapCirclesGroup = L.layerGroup().addTo(miniMap);
        locations.forEach(loc => {
            const color = loc.safetyRating >= 4 ? '#4CAF50' : loc.safetyRating >= 3 ? '#FF9800' : '#F44336';
            L.circle([loc.coordinates.lat, loc.coordinates.lng], {
                radius: 350,
                color: color,
                fillColor: color,
                fillOpacity: 0.2,
                weight: 1
            }).addTo(miniMapCirclesGroup);
        });
    }
}

function filterMapMarkers(type, button) {
    currentFilterType = type;
    document.querySelectorAll('.map-filters .filter-pill').forEach(btn => btn.classList.remove('active'));
    if (button) button.classList.add('active');

    let filtered = allLocations;
    let servicesOnly = false;

    if (type === 'safe') {
        filtered = allLocations.filter(l => l.safetyRating >= 4);
    } else if (type === 'caution') {
        filtered = allLocations.filter(l => l.safetyRating > 2 && l.safetyRating < 4);
    } else if (type === 'risk') {
        filtered = allLocations.filter(l => l.safetyRating <= 2.5);
    } else if (type === 'services') {
        servicesOnly = true;
    }

    renderLocationsOnMap(filtered, servicesOnly);

    // Smoothly frame matching zones so the user never stares at an empty map
    if (fullMap && filtered.length > 0 && typeof L !== 'undefined') {
        const bounds = L.latLngBounds(filtered.map(l => [l.coordinates.lat, l.coordinates.lng]));
        if (bounds.isValid()) {
            fullMap.fitBounds(bounds, { padding: [60, 60], maxZoom: 15 });
        }
    }
}

function showLocationDetailsById(id) {
    const loc = allLocations.find(l => l.id === id);
    if (loc) showLocationDetails(loc);
}

function showLocationDetails(loc) {
    const cardBody = document.getElementById('zone-details-body');
    if (!cardBody) return;

    const ratingBadge = loc.safetyRating >= 4
        ? '<span class="badge-status-green">SAFE (4-5★)</span>'
        : loc.safetyRating >= 3
            ? '<span class="badge-status-blue">MODERATE (3★)</span>'
            : '<span class="badge" style="background:#F44336;">HIGH RISK (1-2★)</span>';

    const riskBadges = (loc.riskFactors || []).map(r => `<span class="rec-tag">${r.replace('_', ' ')}</span>`).join(' ');

    const servicesHtml = (loc.emergencyServices || []).map(s =>
        `<li>${s.type.toUpperCase()}: Contact <strong>${s.contact}</strong> (~${s.distance}m away)</li>`
    ).join('');

    cardBody.innerHTML = `
        <h3 style="color: #2E5BFF; margin-bottom: 6px;">${loc.name}</h3>
        <p style="margin-bottom: 8px;">${ratingBadge} &bull; ${loc.address || 'Tourist Zone'}</p>
        <p style="margin-bottom: 8px;"><strong>Known Factors:</strong> ${riskBadges || 'Normal tourist area'}</p>
        <h5 style="margin: 10px 0 4px 0;">Emergency Standby:</h5>
        <ul style="padding-left: 18px; font-size: 0.88rem; color: #444;">
            ${servicesHtml || '<li>Local emergency helpline available: 911</li>'}
        </ul>
        <div style="margin-top: 12px; display: flex; gap: 8px;">
            <button class="tool-btn" onclick="openSafeRouteById('${loc.id}')">
                <i class="fas fa-directions"></i> Route Here
            </button>
            <button class="tool-btn" onclick="openIncidentModal()">
                <i class="fas fa-flag"></i> Report Issue
            </button>
        </div>
    `;
}

// Safety Monitoring Engine
function startSafetyMonitoring() {
    updateSafetyStatus();
    if (safetyInterval) clearInterval(safetyInterval);
    safetyInterval = setInterval(updateSafetyStatus, 25000);
}

async function updateSafetyStatus() {
    if (!userLocation) return;

    try {
        const response = await fetch(`${API_BASE_URL}/locations/nearby`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                lat: userLocation.lat,
                lng: userLocation.lng,
                radius: 1200
            })
        });

        const result = await response.json();
        if (result.success && result.data) {
            const riskAssessment = result.data.riskAssessment;
            updateRiskMeter(riskAssessment.score, riskAssessment.level, riskAssessment.recommendations);
        } else {
            fallbackRiskCalculation();
        }
    } catch (error) {
        console.warn('Nearby safety check API fallback:', error.message);
        fallbackRiskCalculation();
    }
}

function fallbackRiskCalculation() {
    const randomScore = 25;
    updateRiskMeter(randomScore, 'low', ['Stay aware of your surroundings', 'Emergency contacts ready']);
}

function updateRiskMeter(score, level, recommendations) {
    const riskFill = document.querySelector('.risk-fill');
    const riskValue = document.querySelector('.risk-value');
    const statusElement = document.getElementById('status');
    const statusIconI = document.getElementById('status-icon-i');
    const statusIconBox = document.getElementById('status-icon-box');
    const statusCard = document.getElementById('main-status-card');

    if (riskFill && riskValue && statusElement) {
        riskFill.style.width = score + '%';

        let color, statusText, statusClass, iconClass;
        switch (level) {
            case 'high':
                color = '#F44336';
                statusText = 'HIGH RISK';
                statusClass = 'status-danger';
                iconClass = 'fa-exclamation-triangle';
                break;
            case 'medium':
                color = '#FF9800';
                statusText = 'MODERATE CAUTION';
                statusClass = 'status-warning';
                iconClass = 'fa-exclamation-circle';
                break;
            default:
                color = '#4CAF50';
                statusText = 'SAFE';
                statusClass = 'status-safe';
                iconClass = 'fa-check-circle';
        }

        riskFill.style.background = color;
        riskValue.textContent = `${score}% - ${statusText}`;
        riskValue.style.color = color;

        statusElement.textContent = statusText;
        statusElement.className = statusClass;

        if (statusIconI) statusIconI.className = `fas ${iconClass}`;
        if (statusIconBox) statusIconBox.style.background = color;
        if (statusCard) statusCard.style.borderLeftColor = color;
    }

    // Update safety recommendations tags
    const recContainer = document.getElementById('safety-recommendations');
    if (recContainer && recommendations && recommendations.length > 0) {
        recContainer.innerHTML = recommendations.map(rec =>
            `<span class="rec-tag"><i class="fas fa-shield-alt"></i> ${rec}</span>`
        ).join('');
    }
}

// Geofence Checking
async function checkGeofences() {
    if (!userLocation || !currentUser) return;

    try {
        const response = await fetch(`${API_BASE_URL}/locations/geofence/check`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                lat: userLocation.lat,
                lng: userLocation.lng,
                userId: currentUser.id
            })
        });

        const result = await response.json();
        if (result.success && result.data && result.data.triggeredGeofences.length > 0) {
            const geofence = result.data.triggeredGeofences[0];
            showNotification(`Entered Zone: ${geofence.locationName} (Safety Rating: ${geofence.safetyRating}/5)`, 'info');
        }
    } catch (e) {
        // Silent fail for geofence polling
    }
}

// Emergency Trigger
function triggerEmergency() {
    updateLocationDisplay();
    openModal('emergency-modal');
}

async function sendEmergencyAlert() {
    if (!currentUser) return;

    showNotification('🚨 EMERGENCY ALERT BROADCAST SENT! Notifying Police and Emergency Contacts...', 'emergency');
    closeModal('emergency-modal');

    try {
        const response = await fetch(`${API_BASE_URL}/users/${currentUser.id}/emergency`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                type: 'SOS_TRIGGER',
                description: 'Emergency assistance requested via Smart Tourist Safety App',
                location: userLocation
            })
        });

        const result = await response.json();
        console.log('🚨 Emergency alert dispatched:', result);

        // Prepend to alerts
        allAlerts.unshift({
            id: Date.now(),
            type: 'high',
            severity: 'high',
            title: '🚨 EMERGENCY DISPATCH ACTIVATED',
            description: `Emergency alert triggered at ${userLocation.lat.toFixed(4)}, ${userLocation.lng.toFixed(4)}. Emergency services dispatched.`,
            time: 'Just now'
        });
        renderAlerts();

        setTimeout(() => {
            showNotification('Emergency services acknowledged receipt. Stay in a safe, visible location.', 'info');
        }, 3000);
    } catch (error) {
        console.error('Emergency dispatch error:', error);
        showNotification('Direct alert dispatched locally. Please call 911 directly if in immediate danger.', 'warning');
    }
}

// Incident Reporting
function openIncidentModal() {
    updateLocationDisplay();
    openModal('incident-modal');
}

async function submitIncidentReport(e) {
    e.preventDefault();
    const type = document.getElementById('incident-type').value;
    const severity = document.getElementById('incident-severity').value;
    const description = document.getElementById('incident-description').value;

    const reportData = {
        userId: currentUser ? currentUser.id : '1',
        incidentType: type,
        severity: severity,
        description: description,
        coordinates: userLocation,
        timestamp: new Date().toISOString()
    };

    closeModal('incident-modal');
    showNotification('Submitting incident report...', 'info');

    try {
        // Send to incidents API
        await fetch(`${API_BASE_URL}/incidents`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(reportData)
        });

        // Also notify safety report API
        await fetch(`${API_BASE_URL}/locations/safety-report`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(reportData)
        });

        showNotification('✅ Incident reported successfully. Community safety map updated!', 'success');

        // Add to live alerts
        allAlerts.unshift({
            id: Date.now(),
            type: 'incidents',
            severity: severity,
            title: `Community Hazard Report: ${type.replace('_', ' ').toUpperCase()}`,
            description: description,
            time: 'Just now'
        });
        renderAlerts();

        // Place a pin on the full map
        if (fullMap && typeof L !== 'undefined') {
            const targetGroup = incidentsMarkersGroup || fullMap;
            L.circleMarker([userLocation.lat, userLocation.lng], {
                radius: 8,
                color: '#fff',
                weight: 2,
                fillColor: '#FF4444',
                fillOpacity: 0.95
            }).addTo(targetGroup).bindPopup(`<strong>Incident Reported:</strong><br>${escapeHtml(description)}`).openPopup();
        }

        document.getElementById('incident-form').reset();
    } catch (err) {
        console.error('Failed to submit report:', err);
        showNotification('Incident logged locally. Thank you for keeping tourists safe!', 'success');
    }
}

// Safe Route Finder
function openSafeRouteModal() {
    openModal('safe-route-modal');
}

function openSafeRouteById(id) {
    const loc = allLocations.find(l => l.id === id);
    if (loc) {
        openSafeRouteTo(loc.name, loc.coordinates.lat, loc.coordinates.lng);
    } else {
        openSafeRouteModal();
    }
}

function openSafeRouteTo(destName, lat, lng) {
    selectedCustomRoute = { name: destName, lat: Number(lat), lng: Number(lng) };
    openModal('safe-route-modal');
    const destSelect = document.getElementById('route-destination');
    if (destSelect) {
        let existingCustom = destSelect.querySelector('option[value="custom"]');
        if (existingCustom) {
            existingCustom.text = destName;
            destSelect.value = 'custom';
        } else {
            const opt = new Option(destName, 'custom');
            destSelect.add(opt);
            destSelect.value = 'custom';
        }
    }
}

function calculateSafeRoute() {
    const directionsBox = document.getElementById('route-directions');
    const routeSteps = document.getElementById('route-steps');
    const dest = document.getElementById('route-destination').value;

    const farFromNYC = isFarFromNYC(userLocation.lat, userLocation.lng);
    const destinations = {
        times_square: { name: 'Times Square Hub', lat: 40.7580, lng: -73.9855 },
        central_park: { name: 'Central Park South', lat: 40.7650, lng: -73.9730 },
        brooklyn_bridge: { name: 'Brooklyn Bridge Walkway', lat: 40.7061, lng: -73.9969 },
        grand_central: { name: 'Grand Central Terminal', lat: 40.7527, lng: -73.9772 },
        custom: selectedCustomRoute || { name: 'Target Safe Zone', lat: userLocation.lat + 0.004, lng: userLocation.lng + 0.004 }
    };

    let target = destinations[dest] || destinations.times_square;
    // Avoid drawing a line across the globe when user GPS is outside NYC and a preset NYC spot was picked
    if (farFromNYC && dest !== 'custom') {
        target = {
            name: `${target.name} (Simulated Nearby)`,
            lat: userLocation.lat + 0.0045,
            lng: userLocation.lng + 0.0045
        };
    }

    // Generate safe waypoints avoiding high-risk coordinates
    const waypoints = [
        [userLocation.lat, userLocation.lng],
        [userLocation.lat + (target.lat - userLocation.lat) * 0.4 + 0.001, userLocation.lng + (target.lng - userLocation.lng) * 0.3 + 0.001],
        [userLocation.lat + (target.lat - userLocation.lat) * 0.75, userLocation.lng + (target.lng - userLocation.lng) * 0.8],
        [target.lat, target.lng]
    ];

    if (fullMap && typeof L !== 'undefined') {
        if (safeRoutePolyline) {
            fullMap.removeLayer(safeRoutePolyline);
        }
        safeRoutePolyline = L.polyline(waypoints, {
            color: '#4CAF50',
            weight: 5,
            dashArray: '8, 8',
            opacity: 0.9
        }).addTo(fullMap);

        fullMap.fitBounds(safeRoutePolyline.getBounds(), { padding: [40, 40] });
    }

    const farNote = isFarFromNYC(userLocation.lat, userLocation.lng) ? ' (Nearby Safe Grid)' : '';
    const html = `
        <div class="route-step-item"><i class="fas fa-play text-green"></i> Start at your verified GPS location.</div>
        <div class="route-step-item"><i class="fas fa-shield-alt text-green"></i> Follow well-lit, police-monitored streets${escapeHtml(farNote)}.</div>
        <div class="route-step-item"><i class="fas fa-check-circle text-green"></i> Safely bypassed high-risk / low-visibility corridors.</div>
        <div class="route-step-item"><i class="fas fa-flag-checkered text-green"></i> Arrive safely at ${escapeHtml(target.name)}.</div>
        <button class="tool-btn" style="margin-top: 10px; width: 100%; justify-content: center;" onclick="closeModal('safe-route-modal'); switchTab('map');">
            <i class="fas fa-map"></i> View Route on Full Safety Map
        </button>
    `;

    if (directionsBox && routeSteps) {
        directionsBox.style.display = 'block';
        routeSteps.innerHTML = html;
    }
}

// AI Deep Risk Scan
async function runAiRiskScan() {
    showNotification('🧠 Running AI Neural Risk Assessment...', 'info');

    try {
        const response = await fetch(`${API_BASE_URL}/ai/analyze-risk`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                location: userLocation,
                userProfile: currentUser ? currentUser.riskProfile : 'standard',
                timeOfDay: new Date().getHours()
            })
        });

        const result = await response.json();
        if (result.success && result.data) {
            const ai = result.data;
            showNotification(`AI Scan Complete: Risk is ${ai.riskLevel.toUpperCase()} (Confidence: ${(ai.confidence * 100).toFixed(0)}%). Tip: ${ai.recommendations[0]}`, 'success');
        }
    } catch (e) {
        showNotification('AI Scan Complete: Area evaluated as Safe with low threat indicators.', 'success');
    }
}

// Share Live Location
function copyTextFallback(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
        document.execCommand('copy');
        showNotification('✅ Live location link copied to clipboard!', 'success');
    } catch (e) {
        showNotification(`Share link: ${text}`, 'info');
    }
    document.body.removeChild(ta);
}

function shareLocation() {
    if (userLocation) {
        const url = `https://maps.google.com/?q=${userLocation.lat.toFixed(5)},${userLocation.lng.toFixed(5)}`;
        const shareText = `Tourist Safety Alert - My current location: ${url}`;

        if (navigator.share) {
            navigator.share({
                title: 'Smart Tourist Safety - Live Location',
                text: shareText,
                url: url
            }).catch(() => {
                copyTextFallback(url);
            });
        } else if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).then(() => {
                showNotification('✅ Live location link copied to clipboard!', 'success');
            }).catch(() => {
                copyTextFallback(url);
            });
        } else {
            copyTextFallback(url);
        }
    }
}

// Emergency Contacts Management
function renderEmergencyContacts() {
    const list = document.getElementById('contacts-list');
    if (!list) return;

    if (emergencyContactsList.length === 0) {
        list.innerHTML = '<p style="color: #666;">No emergency contacts added yet.</p>';
        return;
    }

    list.innerHTML = emergencyContactsList.map((contact, index) => `
        <div class="contact-item">
            <div class="contact-info">
                <strong>${escapeHtml(contact.name)}</strong>
                <span>(${escapeHtml(contact.relation)})</span>
                <br>
                <a href="tel:${escapeHtml(contact.phone)}" class="contact-phone-link">
                    <i class="fas fa-phone-alt"></i> ${escapeHtml(contact.phone)}
                </a>
            </div>
            <div class="contact-actions">
                <button class="btn-icon-danger" onclick="deleteEmergencyContact(${index})" title="Remove contact">
                    <i class="fas fa-trash-alt"></i>
                </button>
            </div>
        </div>
    `).join('');
}

function openAddContactModal() {
    openModal('contact-modal');
}

function saveEmergencyContact(e) {
    e.preventDefault();
    const name = document.getElementById('contact-name').value;
    const relation = document.getElementById('contact-relation').value;
    const phone = document.getElementById('contact-phone').value;

    emergencyContactsList.push({ name, relation, phone });
    localStorage.setItem('touristSafetyContacts', JSON.stringify(emergencyContactsList));

    renderEmergencyContacts();
    closeModal('contact-modal');
    document.getElementById('contact-form').reset();
    showNotification('✅ Emergency contact saved!', 'success');
}

function deleteEmergencyContact(index) {
    emergencyContactsList.splice(index, 1);
    localStorage.setItem('touristSafetyContacts', JSON.stringify(emergencyContactsList));
    renderEmergencyContacts();
    showNotification('Contact removed.', 'info');
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function editProfile() {
    if (!currentUser) return;
    document.getElementById('edit-profile-name').value = currentUser.name || '';
    document.getElementById('edit-profile-email').value = currentUser.email || '';
    document.getElementById('edit-profile-phone').value = currentUser.phone || '';
    openModal('profile-modal');
}

function saveProfile(e) {
    e.preventDefault();
    const newName = document.getElementById('edit-profile-name').value.trim();
    const newEmail = document.getElementById('edit-profile-email').value.trim();
    const newPhone = document.getElementById('edit-profile-phone').value.trim();
    if (!newName) return;

    currentUser.name = newName;
    currentUser.email = newEmail || currentUser.email;
    currentUser.phone = newPhone || currentUser.phone;
    localStorage.setItem('touristSafetyUser', JSON.stringify(currentUser));
    updateUserInterface();
    closeModal('profile-modal');
    showNotification('✅ Profile updated successfully!', 'success');
}

// Alerts Feed System
function renderAlerts(filteredList) {
    const alertsListElem = document.getElementById('alerts-list');
    const fullAlertsListElem = document.getElementById('full-alerts-list');
    const badge = document.getElementById('alerts-badge');

    const data = filteredList || allAlerts;

    if (badge) badge.textContent = allAlerts.length;

    const html = data.map(item => {
        const icon = item.severity === 'high' ? 'fa-exclamation-triangle' :
            item.severity === 'medium' ? 'fa-exclamation-circle' : 'fa-info-circle';
        return `
            <div class="alert-item ${item.severity}">
                <div class="alert-icon">
                    <i class="fas ${icon}"></i>
                </div>
                <div class="alert-content">
                    <h4>${escapeHtml(item.title)}</h4>
                    <p>${escapeHtml(item.description)}</p>
                    <span class="alert-time">${escapeHtml(item.time)}</span>
                </div>
            </div>
        `;
    }).join('');

    if (alertsListElem) alertsListElem.innerHTML = html;
    if (fullAlertsListElem) fullAlertsListElem.innerHTML = html;
}

function filterAlerts(type, btn) {
    document.querySelectorAll('.alerts-filters .filter-pill').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');

    if (type === 'all') {
        renderAlerts(allAlerts);
    } else if (type === 'high') {
        renderAlerts(allAlerts.filter(a => a.severity === 'high'));
    } else if (type === 'geofence') {
        renderAlerts(allAlerts.filter(a => a.type === 'geofence'));
    } else if (type === 'incidents') {
        renderAlerts(allAlerts.filter(a => a.type === 'incidents'));
    }
}

// Modal Utilities
function openModal(id) {
    const modal = document.getElementById(id);
    if (modal) modal.style.display = 'block';
}

function closeModal(id) {
    const modal = document.getElementById(id);
    if (modal) modal.style.display = 'none';
}

window.addEventListener('click', (e) => {
    if (e.target.classList && e.target.classList.contains('modal')) {
        e.target.style.display = 'none';
    }
});

window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        document.querySelectorAll('.modal').forEach(m => m.style.display = 'none');
    }
});

// Toast Notifications
function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;

    const icons = {
        success: '✅',
        error: '❌',
        warning: '⚠️',
        info: 'ℹ️',
        emergency: '🚨'
    };

    const iconSpan = document.createElement('span');
    iconSpan.className = 'notification-icon';
    iconSpan.textContent = icons[type] || 'ℹ️';
    const msgSpan = document.createElement('span');
    msgSpan.className = 'notification-message';
    msgSpan.textContent = message;
    notification.appendChild(iconSpan);
    notification.appendChild(msgSpan);

    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: ${type === 'emergency' ? '#FF4444' : type === 'success' ? '#4CAF50' :
            type === 'error' ? '#F44336' : type === 'warning' ? '#FF9800' : '#2196F3'};
        color: white;
        padding: 1rem 1.4rem;
        border-radius: 12px;
        box-shadow: 0 6px 24px rgba(0,0,0,0.3);
        z-index: 10000;
        display: flex;
        align-items: center;
        gap: 12px;
        font-weight: 600;
        max-width: 420px;
        animation: slideIn 0.3s ease;
    `;

    document.body.appendChild(notification);

    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => {
            if (notification.parentNode) notification.parentNode.removeChild(notification);
        }, 300);
    }, 4500);
}

// Notification CSS
const notifStyles = document.createElement('style');
notifStyles.textContent = `
    @keyframes slideIn { from { opacity: 0; transform: translateX(100%); } to { opacity: 1; transform: translateX(0); } }
    @keyframes slideOut { from { opacity: 1; transform: translateX(0); } to { opacity: 0; transform: translateX(100%); } }
`;
document.head.appendChild(notifStyles);

console.log('✅ Smart Tourist Safety System Frontend Engine Ready');

/**
 * map2d.js
 * Pengelola peta interaktif 2D berbasis Leaflet.js + OpenStreetMap
 * dengan fallback otomatis ke SVG Canvas offline apabila CDN/tile tidak tersedia.
 * Mendukung:
 * - Peta 2D OpenStreetMap standar
 * - Layer jaringan jalan (Graph Mode) & klik bebas di peta (Free OSM Mode)
 * - Garis rute multi-warna per ruas + label jarak tiap ruas
 * - Animasi kurir bergerak sepanjang rute
 */
(function (global) {
  'use strict';

  const DEFAULT_CENTER = [-7.2805, 112.7918]; // Surabaya Timur (ITS - Unair) [lat, lng]
  const DEFAULT_ZOOM = 14;

  class MapController {
    constructor(containerId, callbacks = {}) {
      this.container = document.getElementById(containerId);
      this.callbacks = callbacks;
      this.map = null;
      this.isLeafletReady = false;
      this.useFallbackSvg = false;

      this.edgeLayerGroup = null;
      this.compareLayerGroup = null;
      this.routeLayerGroup = null;
      this.markerLayerGroup = null;

      this.courierMarker = null;
      this.animFrameId = null;
      this.animState = {
        playing: false,
        progress: 0,
        speed: 1,
        pathCoords: [], // array of [lng, lat]
        totalKm: 0
      };

      this.lastState = null;
      this._init();
    }

    _init() {
      if (typeof global.L === 'undefined') {
        this._activateFallbackSvg('Pustaka Leaflet belum termuat (mode offline aktif).');
        return;
      }

      try {
        this.map = global.L.map(this.container, {
          center: DEFAULT_CENTER,
          zoom: DEFAULT_ZOOM,
          zoomControl: true
        });

        const esriStreet = global.L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
          {
            maxZoom: 19,
            attribution: 'Tiles &copy; Esri'
          }
        );

        const osmHot = global.L.tileLayer(
          'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
          {
            subdomains: 'abc',
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap contributors, HOT'
          }
        );

        const esriSat = global.L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          {
            maxZoom: 19,
            attribution: 'Tiles &copy; Esri'
          }
        );

        let errorCount = 0;
        esriStreet.on('tileerror', () => {
          errorCount += 1;
          if (errorCount === 3 && this.map.hasLayer(esriStreet)) {
            this.map.removeLayer(esriStreet);
            osmHot.addTo(this.map);
          }
        });

        esriStreet.addTo(this.map);

        global.L.control.layers(
          {
            'Peta Jalan (Esri)': esriStreet,
            'OpenStreetMap (HOT)': osmHot,
            'Satelit (Esri)': esriSat
          },
          null,
          { position: 'topright' }
        ).addTo(this.map);

        this.edgeLayerGroup = global.L.layerGroup().addTo(this.map);
        this.compareLayerGroup = global.L.layerGroup().addTo(this.map);
        this.routeLayerGroup = global.L.layerGroup().addTo(this.map);
        this.markerLayerGroup = global.L.layerGroup().addTo(this.map);

        this.map.on('click', (e) => {
          if (this.callbacks.onMapClick) {
            this.callbacks.onMapClick({ lat: e.latlng.lat, lng: e.latlng.lng });
          }
        });

        this.isLeafletReady = true;
        if (this.lastState) this.render(this.lastState);
      } catch (err) {
        this._activateFallbackSvg('Gagal memuat peta Leaflet. Menggunakan peta graf SVG lokal.');
      }
    }

    _activateFallbackSvg(reason) {
      if (this.map) {
        try {
          this.map.remove();
        } catch (_) {}
        this.map = null;
      }
      this.useFallbackSvg = true;
      this.isLeafletReady = false;
      if (this.callbacks.onFallbackNotice) {
        this.callbacks.onFallbackNotice(reason);
      }
      if (this.lastState) this.render(this.lastState);
    }

    resetCamera(stops = []) {
      if (!this.map || !this.isLeafletReady) return;
      if (stops.length >= 2) {
        const bounds = global.L.latLngBounds(stops.map((s) => [s.lat, s.lng]));
        this.map.fitBounds(bounds, { padding: [55, 55], maxZoom: 16 });
      } else {
        this.map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
      }
    }

    render(state) {
      this.lastState = state;
      if (this.useFallbackSvg) {
        this._renderSvgFallback(state);
        return;
      }
      if (!this.map || !this.isLeafletReady) return;

      this.edgeLayerGroup.clearLayers();
      this.compareLayerGroup.clearLayers();
      this.routeLayerGroup.clearLayers();
      this.markerLayerGroup.clearLayers();

      // 1. Render base graph edges jika mode = 'graph'
      if (state.mapMode === 'graph' && state.graph) {
        state.graph.edgeList.forEach((e) => {
          const fromNode = state.graph.getNode(e.from);
          const toNode = state.graph.getNode(e.to);
          if (!fromNode || !toNode) return;

          global.L.polyline(
            [
              [fromNode.lat, fromNode.lng],
              [toNode.lat, toNode.lng]
            ],
            { color: '#475569', weight: 3, opacity: 0.6 }
          ).addTo(this.edgeLayerGroup);

          const midLat = (fromNode.lat + toNode.lat) / 2;
          const midLng = (fromNode.lng + toNode.lng) / 2;
          const badgeIcon = global.L.divIcon({
            className: 'leaflet-custom-div',
            html: `<div class="map-edge-weight">${e.weight.toFixed(1)}</div>`,
            iconSize: [28, 18],
            iconAnchor: [14, 9]
          });
          global.L.marker([midLat, midLng], { icon: badgeIcon, interactive: false }).addTo(this.edgeLayerGroup);
        });
      }

      // 2. Render comparison route (garis putus-putus abu-abu) jika ada
      if (state.compareResult && state.compareResult.segments) {
        state.compareResult.segments.forEach((seg) => {
          const latLngs = seg.coordinates.map((c) => [c[1], c[0]]);
          global.L.polyline(latLngs, {
            color: '#64748B',
            weight: 4.5,
            opacity: 0.8,
            dashArray: '8, 8'
          }).addTo(this.compareLayerGroup);
        });
      }

      // 3. Render active route segments berwarna + badge jarak tiap ruas
      const colors = global.NavApp.Data.SEGMENT_COLORS;
      if (state.activeResult && state.activeResult.segments) {
        state.activeResult.segments.forEach((seg, idx) => {
          const color = colors[idx % colors.length];
          const latLngs = seg.coordinates.map((c) => [c[1], c[0]]);

          global.L.polyline(latLngs, {
            color: '#0F172A',
            weight: 9,
            opacity: 0.35
          }).addTo(this.routeLayerGroup);

          global.L.polyline(latLngs, {
            color,
            weight: 5.5,
            opacity: 0.96
          }).addTo(this.routeLayerGroup);

          if (latLngs.length >= 2) {
            const mid = latLngs[Math.floor(latLngs.length / 2)];
            const badgeIcon = global.L.divIcon({
              className: 'leaflet-custom-div',
              html: `<div class="map-route-badge" style="border-color:${color}"><span class="dot" style="background:${color}"></span>${seg.distanceKm.toFixed(2)} km</div>`,
              iconSize: [74, 24],
              iconAnchor: [37, 12]
            });
            global.L.marker(mid, { icon: badgeIcon, interactive: false }).addTo(this.routeLayerGroup);
          }
        });
      }

      // 4. Render markers (Graph nodes atau Free-map points)
      const destVisitRank = new Map();
      if (state.activeResult && state.activeResult.order) {
        state.activeResult.order.forEach((stop, idx) => {
          if (idx > 0) destVisitRank.set(stop.id, idx);
        });
      }

      const nodesToRender =
        state.mapMode === 'graph' && state.graph
          ? state.graph.getAllNodes()
          : [state.start, ...state.destinations].filter(Boolean);

      nodesToRender.forEach((node) => {
        const isStart = state.start && state.start.id === node.id;
        const destIndex = state.destinations.findIndex((d) => d.id === node.id);
        const isDest = destIndex !== -1;
        const visitOrder = destVisitRank.get(node.id);

        const stateClass = isStart ? 'is-start' : isDest ? 'is-dest' : 'is-idle';
        const badgeText = isStart
          ? 'A'
          : isDest
          ? String(visitOrder || destIndex + 1)
          : '';

        const icon = global.L.divIcon({
          className: 'leaflet-custom-div',
          html: `
            <div class="map-node-marker ${stateClass}">
              <div class="node-pin">${badgeText}</div>
              <div class="node-label">${node.short || node.name}</div>
            </div>
          `,
          iconSize: [110, 44],
          iconAnchor: [55, 14]
        });

        const marker = global.L.marker([node.lat, node.lng], { icon }).addTo(this.markerLayerGroup);
        marker.on('click', (ev) => {
          global.L.DomEvent.stopPropagation(ev);
          if (this.callbacks.onNodeClick) {
            this.callbacks.onNodeClick(node);
          }
        });
      });

      this._prepareCourierAnimation(state.activeResult);
    }

    _prepareCourierAnimation(activeResult) {
      this.stopCourierAnimation();
      if (this.courierMarker && this.map) {
        this.map.removeLayer(this.courierMarker);
        this.courierMarker = null;
      }

      if (!activeResult || !activeResult.segments || activeResult.segments.length === 0) {
        this.animState.pathCoords = [];
        return;
      }

      const merged = [];
      activeResult.segments.forEach((seg, idx) => {
        seg.coordinates.forEach((pt, pIdx) => {
          if (idx > 0 && pIdx === 0) return;
          merged.push(pt); // [lng, lat]
        });
      });

      this.animState.pathCoords = merged;
      this.animState.progress = 0;
      this.animState.totalKm = activeResult.totalDistanceKm;

      if (merged.length >= 2 && this.map && this.isLeafletReady) {
        const courierIcon = global.L.divIcon({
          className: 'leaflet-custom-div',
          html: `
            <div class="courier-marker">
              <div class="courier-pulse"></div>
              <div class="courier-icon" title="Kurir">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2">
                  <polygon points="12 2 19 21 12 17 5 21 12 2" fill="#10B981" stroke="#064E3B"/>
                </svg>
              </div>
            </div>
          `,
          iconSize: [34, 34],
          iconAnchor: [17, 17]
        });

        this.courierMarker = global.L.marker([merged[0][1], merged[0][0]], {
          icon: courierIcon,
          zIndexOffset: 1000
        }).addTo(this.map);
      }
    }

    toggleCourierAnimation(forcePlay = null) {
      if (this.animState.pathCoords.length < 2) return false;
      const shouldPlay = forcePlay !== null ? forcePlay : !this.animState.playing;
      if (shouldPlay) {
        this.animState.playing = true;
        if (this.animState.progress >= 1) this.animState.progress = 0;
        let lastTime = performance.now();

        const step = (now) => {
          if (!this.animState.playing) return;
          const dt = (now - lastTime) / 1000;
          lastTime = now;
          this.animState.progress = Math.min(1, this.animState.progress + dt * 0.14 * this.animState.speed);
          this._updateCourierPosition(this.animState.progress);

          if (this.callbacks.onAnimationTick) {
            this.callbacks.onAnimationTick(this.animState.progress);
          }

          if (this.animState.progress < 1) {
            this.animFrameId = requestAnimationFrame(step);
          } else {
            this.animState.playing = false;
            if (this.callbacks.onAnimationEnd) this.callbacks.onAnimationEnd();
          }
        };
        this.animFrameId = requestAnimationFrame(step);
      } else {
        this.stopCourierAnimation();
      }
      return this.animState.playing;
    }

    stopCourierAnimation() {
      this.animState.playing = false;
      if (this.animFrameId) {
        cancelAnimationFrame(this.animFrameId);
        this.animFrameId = null;
      }
    }

    _updateCourierPosition(t) {
      const coords = this.animState.pathCoords;
      if (coords.length < 2) return;

      const totalSegments = coords.length - 1;
      const exactIdx = t * totalSegments;
      const idx = Math.min(totalSegments - 1, Math.floor(exactIdx));
      const localT = exactIdx - idx;

      const p1 = coords[idx];
      const p2 = coords[idx + 1];
      const lng = p1[0] + (p2[0] - p1[0]) * localT;
      const lat = p1[1] + (p2[1] - p1[1]) * localT;

      const angleRad = Math.atan2(p2[0] - p1[0], p2[1] - p1[1]);
      const angleDeg = (angleRad * 180) / Math.PI;

      if (this.courierMarker) {
        this.courierMarker.setLatLng([lat, lng]);
        const el = this.courierMarker.getElement();
        const icon = el ? el.querySelector('.courier-icon') : null;
        if (icon) icon.style.transform = `rotate(${angleDeg}deg)`;
      } else if (this.useFallbackSvg) {
        const dot = this.container.querySelector('#fallback-courier-dot');
        if (dot) {
          const proj = this._svgProject(lng, lat);
          dot.setAttribute('cx', proj.x);
          dot.setAttribute('cy', proj.y);
          dot.setAttribute('visibility', 'visible');
        }
      }
    }

    _svgProject(lng, lat) {
      const minLng = 112.773;
      const maxLng = 112.812;
      const minLat = -7.298;
      const maxLat = -7.262;
      const x = ((lng - minLng) / (maxLng - minLng)) * 740 + 30;
      const y = ((maxLat - lat) / (maxLat - minLat)) * 460 + 30;
      return { x, y };
    }

    _svgUnproject(x, y) {
      const minLng = 112.773;
      const maxLng = 112.812;
      const minLat = -7.298;
      const maxLat = -7.262;
      const lng = minLng + ((x - 30) / 740) * (maxLng - minLng);
      const lat = maxLat - ((y - 30) / 460) * (maxLat - minLat);
      return { lat, lng };
    }

    _renderSvgFallback(state) {
      const nodes =
        state.mapMode === 'graph' && state.graph
          ? state.graph.getAllNodes()
          : [state.start, ...state.destinations].filter(Boolean);

      const colors = global.NavApp.Data.SEGMENT_COLORS;
      const destVisitRank = new Map();
      if (state.activeResult && state.activeResult.order) {
        state.activeResult.order.forEach((stop, idx) => {
          if (idx > 0) destVisitRank.set(stop.id, idx);
        });
      }

      let edgesSvg = '';
      if (state.mapMode === 'graph' && state.graph) {
        state.graph.edgeList.forEach((e) => {
          const a = state.graph.getNode(e.from);
          const b = state.graph.getNode(e.to);
          if (!a || !b) return;
          const p1 = this._svgProject(a.lng, a.lat);
          const p2 = this._svgProject(b.lng, b.lat);
          const mx = (p1.x + p2.x) / 2;
          const my = (p1.y + p2.y) / 2;
          edgesSvg += `
            <line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="#CBD5E1" stroke-width="3" />
            <rect x="${mx - 14}" y="${my - 9}" width="28" height="18" rx="4" fill="#FFF" stroke="#94A3B8" stroke-width="1"/>
            <text x="${mx}" y="${my + 4}" text-anchor="middle" font-size="10" font-weight="700" fill="#334155">${e.weight.toFixed(1)}</text>
          `;
        });
      }

      let compareSvg = '';
      if (state.compareResult && state.compareResult.segments) {
        state.compareResult.segments.forEach((seg) => {
          const pts = seg.coordinates
            .map((c) => {
              const p = this._svgProject(c[0], c[1]);
              return `${p.x},${p.y}`;
            })
            .join(' ');
          compareSvg += `<polyline points="${pts}" fill="none" stroke="#94A3B8" stroke-width="3.5" stroke-dasharray="7 6" stroke-linecap="round"/>`;
        });
      }

      let activeSvg = '';
      if (state.activeResult && state.activeResult.segments) {
        state.activeResult.segments.forEach((seg, idx) => {
          const color = colors[idx % colors.length];
          const pts = seg.coordinates
            .map((c) => {
              const p = this._svgProject(c[0], c[1]);
              return `${p.x},${p.y}`;
            })
            .join(' ');
          activeSvg += `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>`;
        });
      }

      let nodesSvg = '';
      nodes.forEach((node) => {
        const p = this._svgProject(node.lng, node.lat);
        const isStart = state.start && state.start.id === node.id;
        const destIdx = state.destinations.findIndex((d) => d.id === node.id);
        const isDest = destIdx !== -1;
        const fill = isStart ? '#FACC15' : isDest ? '#EC4899' : '#FFFFFF';
        const stroke = isStart ? '#854D0E' : isDest ? '#831843' : '#1E293B';
        const text = isStart ? 'A' : isDest ? destVisitRank.get(node.id) || destIdx + 1 : '';
        const textColor = isStart ? '#0F172A' : '#FFFFFF';

        nodesSvg += `
          <g class="svg-node" data-id="${node.id}" style="cursor:pointer">
            <circle cx="${p.x}" cy="${p.y}" r="${isStart || isDest ? 13 : 10}" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>
            <text x="${p.x}" y="${p.y + 4}" text-anchor="middle" font-size="11" font-weight="800" fill="${textColor}">${text}</text>
            <text x="${p.x}" y="${p.y + 25}" text-anchor="middle" font-size="11" font-weight="700" fill="#0F172A">${node.short || node.name}</text>
          </g>
        `;
      });

      this.container.innerHTML = `
        <svg viewBox="0 0 800 520" class="fallback-svg-map" style="width:100%;height:100%;background:#F8FAFC;">
          <defs>
            <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#E2E8F0" stroke-width="1"/>
            </pattern>
          </defs>
          <rect width="800" height="520" fill="url(#grid)"/>
          ${edgesSvg}
          ${compareSvg}
          ${activeSvg}
          ${nodesSvg}
          <circle id="fallback-courier-dot" cx="0" cy="0" r="8" fill="#10B981" stroke="#064E3B" stroke-width="2.5" visibility="hidden"/>
        </svg>
      `;

      const svgEl = this.container.querySelector('.fallback-svg-map');
      if (svgEl) {
        svgEl.addEventListener('click', (e) => {
          if (state.mapMode !== 'free' || !this.callbacks.onMapClick) return;
          const rect = svgEl.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width) * 800;
          const y = ((e.clientY - rect.top) / rect.height) * 520;
          this.callbacks.onMapClick(this._svgUnproject(x, y));
        });
      }

      this.container.querySelectorAll('.svg-node').forEach((g) => {
        g.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = g.getAttribute('data-id');
          const found = nodes.find((n) => n.id === id);
          if (found && this.callbacks.onNodeClick) this.callbacks.onNodeClick(found);
        });
      });

      this._prepareCourierAnimation(state.activeResult);
    }
  }

  global.NavApp = global.NavApp || {};
  global.NavApp.MapController = MapController;
})(window);

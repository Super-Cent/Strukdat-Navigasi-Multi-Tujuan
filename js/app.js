/**
 * app.js
 * Pengendali utama aplikasi Navigasi Multi-Tujuan (Grab/Gojek Multi-Stop Simulator).
 * Menghubungkan state pengguna, MapController 3D, algoritma Dijkstra/Greedy,
 * OSRM public routing (untuk mode Peta Bebas), serta visualisasi Graph/Tree/Dijkstra.
 */
(function (global) {
  'use strict';

  const { Data, Algorithms, MapController, Visualizers } = global.NavApp;

  const state = {
    activeTab: 'simulasi', // 'simulasi' | 'graph' | 'tree' | 'dijkstra' | 'penjelasan'
    mapMode: 'graph', // 'graph' | 'free'
    pickMode: 'start', // 'start' | 'dest'
    graph: new Algorithms.RoadGraph(Data.NODES, Data.EDGES),
    start: null,
    destinations: [],
    activeRouteMode: null, // 'sequential' | 'greedy' | null
    sequentialResult: null,
    greedyResult: null,
    compareEnabled: false,
    freeCounter: 0,
    osrmCache: new Map(),
    selectedGraphNodeId: 'unair_c',
    dijkstraUi: {
      sourceId: 'unair_c',
      targetId: 'hang_tuah',
      stepIndex: 0
    }
  };

  let mapCtrl = null;

  // --- Route Resolvers ---

  /**
   * Resolver untuk Mode Graf Jaringan Jalan: menggunakan Algoritma Dijkstra.
   */
  function resolveGraphLeg(fromStop, toStop) {
    const res = Algorithms.dijkstra(state.graph, fromStop.id, toStop.id, {
      fullTree: false,
      recordSteps: false
    });
    const coordinates = res.path.map((id) => {
      const n = state.graph.getNode(id);
      return [n.lng, n.lat];
    });
    const viaNames = res.path.map((id) => state.graph.getNode(id).short || state.graph.getNode(id).name);
    const roadNames = res.edges.map((e) => e.road).filter(Boolean);

    return {
      distanceKm: res.distance,
      pathNodes: res.path,
      coordinates,
      viaText: viaNames.join(' → '),
      roadNames
    };
  }

  /**
   * Resolver untuk Mode Peta Bebas OSM:
   * Mencoba OSRM Driving API (router.project-osrm.org) dengan cache per pasangan titik,
   * dan otomatis fallback ke Haversine jika offline atau API gagal.
   */
  async function resolveFreeLeg(fromStop, toStop) {
    const cacheKey = `${fromStop.id}__${toStop.id}`;
    if (state.osrmCache.has(cacheKey)) {
      return state.osrmCache.get(cacheKey);
    }

    const url = `https://router.project-osrm.org/route/v1/driving/${fromStop.lng},${fromStop.lat};${toStop.lng},${toStop.lat}?overview=full&geometries=geojson`;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const resp = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);

      if (!resp.ok) throw new Error('OSRM HTTP error');
      const json = await resp.json();
      if (!json.routes || !json.routes.length) throw new Error('No OSRM route');

      const route = json.routes[0];
      const legResult = {
        distanceKm: Number((route.distance / 1000).toFixed(2)),
        pathNodes: [fromStop.id, toStop.id],
        coordinates: route.geometry.coordinates,
        viaText: `${fromStop.name} → ${toStop.name} (Jalan OSRM)`,
        roadNames: ['Rute Jalan OpenStreetMap (OSRM)']
      };
      state.osrmCache.set(cacheKey, legResult);
      return legResult;
    } catch (_) {
      const dist = Algorithms.haversineKm(fromStop.lat, fromStop.lng, toStop.lat, toStop.lng);
      const fallback = {
        distanceKm: dist,
        pathNodes: [fromStop.id, toStop.id],
        coordinates: [
          [fromStop.lng, fromStop.lat],
          [toStop.lng, toStop.lat]
        ],
        viaText: `${fromStop.name} → ${toStop.name} (Garis Haversine)`,
        roadNames: ['Estimasi Garis Lurus (Haversine)']
      };
      state.osrmCache.set(cacheKey, fallback);
      return fallback;
    }
  }

  function getActiveResolver() {
    return state.mapMode === 'graph' ? resolveGraphLeg : resolveFreeLeg;
  }

  // --- State & Route Execution ---

  function clearComputedRoutes() {
    state.sequentialResult = null;
    state.greedyResult = null;
    state.activeRouteMode = null;
    state.compareEnabled = false;
  }

  function getActiveResult() {
    if (state.activeRouteMode === 'greedy') return state.greedyResult;
    if (state.activeRouteMode === 'sequential') return state.sequentialResult;
    return null;
  }

  function getCompareResult() {
    if (!state.compareEnabled) return null;
    return state.activeRouteMode === 'greedy' ? state.sequentialResult : state.greedyResult;
  }

  function handleNodeSelect(node) {
    clearComputedRoutes();

    if (state.pickMode === 'start') {
      // Jika sebelumnya ada di destinations, keluarkan dulu
      state.destinations = state.destinations.filter((d) => d.id !== node.id);
      state.start = node;
      // Otomatis pindah ke mode tambah tujuan supaya pengguna langsung bisa klik tujuan
      state.pickMode = 'dest';
    } else {
      if (state.start && state.start.id === node.id) {
        showToast('Titik tersebut sudah dipilih sebagai Titik Awal.');
        renderAll();
        return;
      }
      const existsIdx = state.destinations.findIndex((d) => d.id === node.id);
      if (existsIdx !== -1) {
        state.destinations.splice(existsIdx, 1);
      } else {
        state.destinations.push(node);
      }
    }

    renderAll();
  }

  function handleFreeMapClick(lngLat) {
    if (state.mapMode !== 'free') return;
    clearComputedRoutes();

    state.freeCounter += 1;
    const isStart = state.pickMode === 'start' || !state.start;
    const label = isStart ? 'Titik Awal' : `Tujuan ${state.destinations.length + 1}`;
    const node = {
      id: `free_${state.freeCounter}`,
      name: `${label} (${lngLat.lat.toFixed(4)}, ${lngLat.lng.toFixed(4)})`,
      short: isStart ? 'Awal' : `T${state.destinations.length + 1}`,
      lat: lngLat.lat,
      lng: lngLat.lng
    };

    if (isStart) {
      state.start = node;
      state.pickMode = 'dest';
    } else {
      state.destinations.push(node);
    }

    renderAll();
  }

  async function runRouting(mode) {
    if (!state.start) {
      showToast('Pilih 1 Titik Awal terlebih dahulu di peta.');
      return;
    }
    if (state.destinations.length < 2) {
      showToast('Pilih minimal 2 Titik Tujuan agar simulasi multi-tujuan berjalan.');
      return;
    }

    setBusy(true);
    try {
      const resolver = getActiveResolver();
      if (mode === 'sequential') {
        state.sequentialResult = await Algorithms.solveSequential(state.start, state.destinations, resolver);
        state.activeRouteMode = 'sequential';
        state.compareEnabled = false;
      } else if (mode === 'greedy') {
        state.greedyResult = await Algorithms.solveGreedy(state.start, state.destinations, resolver);
        state.activeRouteMode = 'greedy';
        state.compareEnabled = false;
      } else if (mode === 'compare') {
        const [seqRes, greedyRes] = await Promise.all([
          Algorithms.solveSequential(state.start, state.destinations, resolver),
          Algorithms.solveGreedy(state.start, state.destinations, resolver)
        ]);
        state.sequentialResult = seqRes;
        state.greedyResult = greedyRes;
        state.compareEnabled = true;
        // Tampilkan Greedy sebagai rute utama atau pertahankan mode aktif
        state.activeRouteMode = state.activeRouteMode || 'greedy';
      }

      // Sinkronkan default Dijkstra tab ke ruas pertama
      const active = getActiveResult();
      if (active && active.segments && active.segments[0] && state.mapMode === 'graph') {
        state.dijkstraUi.sourceId = active.segments[0].from.id;
        state.dijkstraUi.targetId = active.segments[0].to.id;
        state.dijkstraUi.stepIndex = 0;
      }

      renderAll();
      mapCtrl.resetCamera([state.start, ...state.destinations]);
    } finally {
      setBusy(false);
    }
  }

  function loadPreset(presetId) {
    const preset = Data.PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    state.mapMode = 'graph';
    state.start = state.graph.getNode(preset.startId);
    state.destinations = preset.destinationIds.map((id) => state.graph.getNode(id)).filter(Boolean);
    state.pickMode = 'dest';
    clearComputedRoutes();
    renderAll();
    // Langsung hitung perbandingan agar pengguna langsung melihat hasil yang interaktif
    runRouting('compare');
  }

  function resetAll() {
    state.start = null;
    state.destinations = [];
    state.pickMode = 'start';
    state.freeCounter = 0;
    clearComputedRoutes();
    mapCtrl.stopCourierAnimation();
    renderAll();
    mapCtrl.resetCamera([]);
  }

  // --- UI Rendering ---

  function setBusy(isBusy) {
    document.querySelectorAll('.action-btn').forEach((btn) => {
      btn.disabled = isBusy;
    });
    const statusEl = document.getElementById('loading-indicator');
    if (statusEl) statusEl.style.display = isBusy ? 'inline-flex' : 'none';
  }

  function showToast(msg) {
    const toast = document.getElementById('toast-banner');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('visible');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.remove('visible'), 3400);
  }

  function renderSelectedStops() {
    const startBox = document.getElementById('selected-start-box');
    const destList = document.getElementById('selected-dest-list');
    const pickStartBtn = document.getElementById('btn-pick-start');
    const pickDestBtn = document.getElementById('btn-pick-dest');

    pickStartBtn.classList.toggle('active', state.pickMode === 'start');
    pickDestBtn.classList.toggle('active', state.pickMode === 'dest');

    if (state.start) {
      startBox.innerHTML = `
        <div class="stop-chip is-start">
          <span class="chip-badge">AWAL</span>
          <span class="chip-name">${state.start.name}</span>
          <button class="chip-remove" id="remove-start" title="Hapus titik awal">&times;</button>
        </div>
      `;
      document.getElementById('remove-start').addEventListener('click', () => {
        state.start = null;
        state.pickMode = 'start';
        clearComputedRoutes();
        renderAll();
      });
    } else {
      startBox.innerHTML = `<div class="empty-hint">Belum dipilih. Klik salah satu titik di peta sebagai <strong>Titik Awal</strong>.</div>`;
    }

    if (state.destinations.length === 0) {
      destList.innerHTML = `<div class="empty-hint">Belum ada titik tujuan. Pilih minimal <strong>2 titik tujuan</strong>.</div>`;
    } else {
      destList.innerHTML = state.destinations
        .map(
          (dest, idx) => `
          <div class="stop-chip is-dest">
            <span class="chip-badge">${idx + 1}</span>
            <span class="chip-name">${dest.name}</span>
            <div class="chip-actions">
              <button class="chip-move" data-idx="${idx}" data-dir="-1" title="Naikkan urutan" ${idx === 0 ? 'disabled' : ''}>↑</button>
              <button class="chip-move" data-idx="${idx}" data-dir="1" title="Turunkan urutan" ${idx === state.destinations.length - 1 ? 'disabled' : ''}>↓</button>
              <button class="chip-remove" data-remove-idx="${idx}" title="Hapus tujuan">&times;</button>
            </div>
          </div>
        `
        )
        .join('');

      destList.querySelectorAll('.chip-move').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.getAttribute('data-idx'));
          const dir = Number(btn.getAttribute('data-dir'));
          const j = i + dir;
          if (j < 0 || j >= state.destinations.length) return;
          const tmp = state.destinations[i];
          state.destinations[i] = state.destinations[j];
          state.destinations[j] = tmp;
          clearComputedRoutes();
          renderAll();
        });
      });

      destList.querySelectorAll('[data-remove-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.getAttribute('data-remove-idx'));
          state.destinations.splice(i, 1);
          clearComputedRoutes();
          renderAll();
        });
      });
    }
  }

  function renderComparisonAndResults() {
    const container = document.getElementById('results-panel');
    const animPanel = document.getElementById('courier-anim-bar');
    const active = getActiveResult();

    if (!active) {
      animPanel.style.display = 'none';
      container.innerHTML = `
        <div class="card result-placeholder">
          <h3>Hasil Rute & Perhitungan Jarak</h3>
          <p class="muted-small">Pilih titik awal dan minimal 2 titik tujuan, lalu tekan <strong>Sesuai Urutan</strong>, <strong>Otomatis (Greedy Algorithm)</strong>, atau <strong>Bandingkan</strong>.</p>
        </div>
      `;
      return;
    }

    animPanel.style.display = 'flex';
    const animBtn = document.getElementById('btn-anim-play');
    const animFill = document.getElementById('anim-progress-fill');
    const animText = document.getElementById('anim-progress-text');
    if (animBtn) animBtn.textContent = '▶ Jalankan Kurir';
    if (animFill) animFill.style.width = '0%';
    if (animText) animText.textContent = `0.00 / ${active.totalDistanceKm.toFixed(2)} km`;

    // Banner perbandingan jika kedua hasil tersedia
    let compareHtml = '';
    if (state.compareEnabled && state.sequentialResult && state.greedyResult) {
      const seqDist = state.sequentialResult.totalDistanceKm;
      const grdDist = state.greedyResult.totalDistanceKm;
      const diff = Number((seqDist - grdDist).toFixed(2));
      const pct = seqDist > 0 ? ((Math.abs(diff) / seqDist) * 100).toFixed(1) : '0.0';

      let insightText = '';
      if (diff > 0.01) {
        insightText = `<strong>Greedy Algorithm lebih hemat ${diff.toFixed(2)} km (${pct}% lebih pendek)</strong> dibanding urutan manual Anda.`;
      } else if (diff < -0.01) {
        insightText = `Urutan manual Anda lebih pendek <strong>${Math.abs(diff).toFixed(2)} km (${pct}%)</strong>. <em>Catatan: Greedy memilih jarak lokal terdekat dan tidak selalu global optimal (TSP).</em>`;
      } else {
        insightText = `Kedua metode menghasilkan total jarak yang <strong>sama optimal (${seqDist.toFixed(2)} km)</strong>.`;
      }

      compareHtml = `
        <div class="compare-cards">
          <button class="compare-card ${state.activeRouteMode === 'sequential' ? 'active' : ''}" id="switch-to-seq">
            <span class="compare-label">Sesuai Urutan</span>
            <strong class="compare-val">${seqDist.toFixed(2)} km</strong>
            <span class="compare-sub">${state.activeRouteMode === 'sequential' ? 'Ditampilkan di peta' : 'Klik untuk lihat'}</span>
          </button>
          <button class="compare-card ${state.activeRouteMode === 'greedy' ? 'active' : ''}" id="switch-to-greedy">
            <span class="compare-label">Otomatis (Greedy)</span>
            <strong class="compare-val">${grdDist.toFixed(2)} km</strong>
            <span class="compare-sub">${state.activeRouteMode === 'greedy' ? 'Ditampilkan di peta' : 'Klik untuk lihat'}</span>
          </button>
        </div>
        <div class="insight-banner">${insightText}</div>
      `;
    }

    const orderChips = active.order
      .map((stop, idx) => {
        const badge = idx === 0 ? 'AWAL' : `#${idx}`;
        const cls = idx === 0 ? 'order-start' : 'order-dest';
        return `<span class="order-chip ${cls}"><strong>${badge}</strong> ${stop.short || stop.name}</span>`;
      })
      .join('<span class="order-arrow">→</span>');

    const colors = Data.SEGMENT_COLORS;
    const rowsHtml = active.segments
      .map((seg, idx) => {
        const color = colors[idx % colors.length];
        return `
          <tr>
            <td>
              <span class="ruas-tag">
                <span class="ruas-dot" style="background:${color}"></span>
                Ruas ${seg.legIndex}
              </span>
              <div class="muted-small">${seg.from.short || seg.from.name} → ${seg.to.short || seg.to.name}</div>
            </td>
            <td>
              <div class="via-path">${seg.viaText}</div>
              ${seg.roadNames && seg.roadNames.length ? `<div class="muted-small">${seg.roadNames.join(' · ')}</div>` : ''}
            </td>
            <td class="num-col"><strong>${seg.distanceKm.toFixed(2)} km</strong></td>
          </tr>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="card result-card">
        <div class="result-header">
          <div>
            <span class="mode-pill">${active.modeLabel}</span>
            <div class="total-distance-big">${active.totalDistanceKm.toFixed(2)} <span>km total</span></div>
          </div>
          <div class="leg-count-badge">${active.segments.length} Ruas</div>
        </div>

        ${compareHtml}

        <div class="visit-order-section">
          <div class="section-label">Urutan Kunjungan Titik Tujuan:</div>
          <div class="order-flow">${orderChips}</div>
        </div>

        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>Ruas</th>
                <th>Lewat / Jalur</th>
                <th class="num-col">Jarak</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="2"><strong>Total Jarak Tempuh</strong></td>
                <td class="num-col"><strong>${active.totalDistanceKm.toFixed(2)} km</strong></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    `;

    document.getElementById('switch-to-seq')?.addEventListener('click', () => {
      state.activeRouteMode = 'sequential';
      renderAll();
    });
    document.getElementById('switch-to-greedy')?.addEventListener('click', () => {
      state.activeRouteMode = 'greedy';
      renderAll();
    });
  }

  function renderTabs() {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === state.activeTab);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${state.activeTab}`);
    });

    if (state.activeTab === 'graph') {
      Visualizers.renderGraphTab(
        document.getElementById('tab-graph'),
        state.graph,
        state,
        state.selectedGraphNodeId,
        (nodeId) => {
          state.selectedGraphNodeId = nodeId;
          renderTabs();
        }
      );
    } else if (state.activeTab === 'tree') {
      Visualizers.renderTreeTab(document.getElementById('tab-tree'), state.graph, state);
    } else if (state.activeTab === 'dijkstra') {
      Visualizers.renderDijkstraTab(
        document.getElementById('tab-dijkstra'),
        state.graph,
        state,
        state.dijkstraUi,
        (nextUi) => {
          state.dijkstraUi = nextUi;
          renderTabs();
        }
      );
    }
  }

  function renderAll() {
    document.getElementById('mode-graph-btn').classList.toggle('active', state.mapMode === 'graph');
    document.getElementById('mode-free-btn').classList.toggle('active', state.mapMode === 'free');
    document.getElementById('free-mode-hint').style.display = state.mapMode === 'free' ? 'block' : 'none';
    document.getElementById('preset-bar').style.display = state.mapMode === 'graph' ? 'flex' : 'none';

    renderSelectedStops();
    renderComparisonAndResults();
    renderTabs();

    if (mapCtrl) {
      mapCtrl.render({
        mapMode: state.mapMode,
        graph: state.graph,
        start: state.start,
        destinations: state.destinations,
        activeResult: getActiveResult(),
        compareResult: getCompareResult()
      });
    }
  }

  // --- Initialization ---

  function init() {
    mapCtrl = new MapController('map-canvas', {
      onNodeClick: (node) => handleNodeSelect(node),
      onMapClick: (lngLat) => handleFreeMapClick(lngLat),
      onFallbackNotice: (reason) => {
        const notice = document.getElementById('map-fallback-notice');
        if (notice) {
          notice.textContent = reason;
          notice.style.display = 'block';
        }
      },
      onAnimationTick: (progress) => {
        const fill = document.getElementById('anim-progress-fill');
        const label = document.getElementById('anim-progress-text');
        const active = getActiveResult();
        if (fill) fill.style.width = `${(progress * 100).toFixed(1)}%`;
        if (label && active) {
          const km = (progress * active.totalDistanceKm).toFixed(2);
          label.textContent = `${km} / ${active.totalDistanceKm.toFixed(2)} km`;
        }
      },
      onAnimationEnd: () => {
        const btn = document.getElementById('btn-anim-play');
        if (btn) btn.textContent = '▶ Putar Ulang Kurir';
      }
    });

    // Tab navigation
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeTab = btn.getAttribute('data-tab');
        renderTabs();
      });
    });

    // Map mode switcher (Graph vs Free OSM)
    document.getElementById('mode-graph-btn').addEventListener('click', () => {
      if (state.mapMode === 'graph') return;
      state.mapMode = 'graph';
      resetAll();
    });
    document.getElementById('mode-free-btn').addEventListener('click', () => {
      if (state.mapMode === 'free') return;
      state.mapMode = 'free';
      resetAll();
    });

    // Pick mode buttons
    document.getElementById('btn-pick-start').addEventListener('click', () => {
      state.pickMode = 'start';
      renderSelectedStops();
    });
    document.getElementById('btn-pick-dest').addEventListener('click', () => {
      state.pickMode = 'dest';
      renderSelectedStops();
    });

    // Routing action buttons
    document.getElementById('btn-run-seq').addEventListener('click', () => runRouting('sequential'));
    document.getElementById('btn-run-greedy').addEventListener('click', () => runRouting('greedy'));
    document.getElementById('btn-run-compare').addEventListener('click', () => runRouting('compare'));
    document.getElementById('btn-reset').addEventListener('click', resetAll);

    // Preset dropdown
    const presetSelect = document.getElementById('preset-select');
    Data.PRESETS.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.label;
      presetSelect.appendChild(opt);
    });
    document.getElementById('btn-load-preset').addEventListener('click', () => {
      loadPreset(presetSelect.value);
    });

    // Courier animation controls
    document.getElementById('btn-anim-play').addEventListener('click', () => {
      const playing = mapCtrl.toggleCourierAnimation();
      document.getElementById('btn-anim-play').textContent = playing ? '⏸ Jeda Kurir' : '▶ Jalankan Kurir';
    });

    // Muat Skenario 1 saat awal dibuka agar aplikasi langsung informatif
    loadPreset(Data.PRESETS[0].id);
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
